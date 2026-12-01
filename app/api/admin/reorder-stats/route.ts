import { NextRequest, NextResponse } from "next/server";
import { FieldValue, Timestamp, type WriteBatch } from "firebase-admin/firestore";
import { AuthError, getAdminDb, requireActiveAdmin } from "@/lib/server/firebase-admin";

export const runtime = "nodejs";
export const maxDuration = 300;

const SCHEMA_VERSION = 1;
const RETENTION_DAYS = 120;
const jsonError = (status: number, error: string) => NextResponse.json({ error }, { status });

function dayKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `d${year}${month}${day}`;
}

function toDate(value: any): Date {
  if (value instanceof Date) return value;
  if (value?.toDate) return value.toDate();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? new Date(0) : parsed;
}

function range() {
  const now = new Date();
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const start = new Date(today);
  start.setDate(start.getDate() - (RETENTION_DAYS - 1));
  const end = new Date(today.getTime() - 1);
  return { now, today, start, end };
}

async function analyze() {
  const db = getAdminDb();
  const { start, end } = range();
  const queries = {
    products: db.collection("products").where("isArchived", "==", false),
    suppliers: db.collection("suppliers"),
    sales: db.collection("sales").where("timestamp", ">=", Timestamp.fromDate(start)).where("timestamp", "<=", Timestamp.fromDate(end)),
    refunds: db.collection("refunds").where("refundedAt", ">=", Timestamp.fromDate(start)).where("refundedAt", "<=", Timestamp.fromDate(end)),
    purchases: db.collection("purchases"),
    payments: db.collection("supplier_payments"),
  };
  const entries = await Promise.all(Object.entries(queries).map(async ([name, query]) => {
    const snapshot = await query.count().get();
    return [name, snapshot.data().count] as const;
  }));
  const counts = Object.fromEntries(entries) as Record<string, number>;
  const scannedDocuments = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const aggregationReads = Object.values(counts).reduce((sum, count) => sum + Math.max(1, Math.ceil(count / 1000)), 0);
  const estimatedWrites = counts.products + counts.suppliers * 2 + 1;
  return {
    counts,
    scannedDocuments,
    aggregationReads,
    estimatedReadsOnRun: scannedDocuments,
    estimatedWrites,
    rangeStart: start.toISOString(),
    rangeEnd: end.toISOString(),
  };
}

type Bucket = { q: number; tx: number };
type SupplierBucket = { purchaseAmount: number; purchaseCount: number; paymentAmount: number; paymentCount: number };

async function commitInChunks(operations: Array<(batch: WriteBatch) => void>) {
  const db = getAdminDb();
  for (let index = 0; index < operations.length; index += 400) {
    const batch = db.batch();
    operations.slice(index, index + 400).forEach((operation) => operation(batch));
    await batch.commit();
  }
}

async function runBackfill(adminUid: string) {
  const db = getAdminDb();
  const { now, today, start, end } = range();
  const [productsSnap, suppliersSnap, salesSnap, refundsSnap, purchasesSnap, paymentsSnap] = await Promise.all([
    db.collection("products").where("isArchived", "==", false).get(),
    db.collection("suppliers").get(),
    db.collection("sales").where("timestamp", ">=", Timestamp.fromDate(start)).where("timestamp", "<=", Timestamp.fromDate(end)).get(),
    db.collection("refunds").where("refundedAt", ">=", Timestamp.fromDate(start)).where("refundedAt", "<=", Timestamp.fromDate(end)).get(),
    db.collection("purchases").get(),
    db.collection("supplier_payments").get(),
  ]);

  const activeProductIds = new Set(productsSnap.docs.map((doc) => doc.id));
  const productBuckets = new Map<string, Record<string, Bucket>>();
  const salesById = new Map<string, any>();
  const bucketFor = (productId: string, key: string) => {
    const days = productBuckets.get(productId) || {};
    const bucket = days[key] || { q: 0, tx: 0 };
    days[key] = bucket;
    productBuckets.set(productId, days);
    return bucket;
  };

  salesSnap.docs.forEach((snapshot) => {
    const sale = snapshot.data();
    if (sale.isDeleted === true) return;
    salesById.set(snapshot.id, sale);
    const key = dayKey(toDate(sale.timestamp));
    const quantities = new Map<string, number>();
    (sale.items || []).forEach((item: any) => quantities.set(item.productId, (quantities.get(item.productId) || 0) + Number(item.quantity || 0)));
    quantities.forEach((quantity, productId) => {
      if (!activeProductIds.has(productId)) return;
      const bucket = bucketFor(productId, key);
      bucket.q += quantity;
      bucket.tx += 1;
    });
  });

  refundsSnap.docs.forEach((snapshot) => {
    const refund = snapshot.data();
    const sale = salesById.get(refund.saleId);
    if (!sale) return;
    const key = dayKey(toDate(sale.timestamp));
    (refund.items || []).forEach((item: any) => {
      if (!activeProductIds.has(item.productId)) return;
      const bucket = bucketFor(item.productId, key);
      const originalQuantity = Number((sale.items || []).find((saleItem: any) => saleItem.productId === item.productId)?.quantity || 0);
      bucket.q -= Number(item.quantity || 0);
      if (Number(item.quantity || 0) >= originalQuantity) bucket.tx -= 1;
    });
  });

  const supplierDays = new Map<string, Record<string, SupplierBucket>>();
  const supplierTotals = new Map<string, { purchaseAmount: number; purchaseCount: number; paidAmount: number; paymentCount: number }>();
  const catalogs = new Map<string, Record<string, any>>();
  const supplierBucketFor = (supplierId: string, key: string) => {
    const days = supplierDays.get(supplierId) || {};
    const bucket = days[key] || { purchaseAmount: 0, purchaseCount: 0, paymentAmount: 0, paymentCount: 0 };
    days[key] = bucket;
    supplierDays.set(supplierId, days);
    return bucket;
  };
  const totalFor = (supplierId: string) => {
    const total = supplierTotals.get(supplierId) || { purchaseAmount: 0, purchaseCount: 0, paidAmount: 0, paymentCount: 0 };
    supplierTotals.set(supplierId, total);
    return total;
  };

  const activePurchases = purchasesSnap.docs
    .filter((snapshot) => snapshot.data().isDeleted !== true)
    .sort((a, b) => toDate(a.data().timestamp).getTime() - toDate(b.data().timestamp).getTime());
  activePurchases.forEach((snapshot) => {
    const purchase = snapshot.data();
    const supplierId = String(purchase.supplierId || "");
    if (!supplierId) return;
    const date = toDate(purchase.timestamp);
    const amount = Number(purchase.totalAmount || 0);
    const total = totalFor(supplierId);
    total.purchaseAmount += amount;
    total.purchaseCount += 1;
    if (date >= start && date <= end) {
      const bucket = supplierBucketFor(supplierId, dayKey(date));
      bucket.purchaseAmount += amount;
      bucket.purchaseCount += 1;
    }
    const products = catalogs.get(supplierId) || {};
    (purchase.items || []).forEach((item: any) => {
      if (!activeProductIds.has(item.productId)) return;
      const previous = products[item.productId];
      products[item.productId] = {
        productId: item.productId,
        productName: item.productName || "Ürün",
        lastPurchaseId: snapshot.id,
        lastPurchaseAt: purchase.timestamp,
        lastQuantity: Number(item.quantity || 0),
        lastUnitCost: Number(item.unitCost || 0),
        purchaseCount: Number(previous?.purchaseCount || 0) + 1,
        needsRepair: false,
      };
    });
    catalogs.set(supplierId, products);
  });

  paymentsSnap.docs.forEach((snapshot) => {
    const payment = snapshot.data();
    if (payment.isDeleted === true) return;
    const supplierId = String(payment.supplierId || "");
    if (!supplierId) return;
    const date = toDate(payment.timestamp);
    const amount = Number(payment.amount || 0);
    const total = totalFor(supplierId);
    total.paidAmount += amount;
    total.paymentCount += 1;
    if (date >= start && date <= end) {
      const bucket = supplierBucketFor(supplierId, dayKey(date));
      bucket.paymentAmount += amount;
      bucket.paymentCount += 1;
    }
  });

  const todayKey = dayKey(today);
  const operations: Array<(batch: WriteBatch) => void> = [];
  productsSnap.docs.forEach((snapshot) => {
    const data = snapshot.data();
    const rebuilt = Object.fromEntries(Object.entries(productBuckets.get(snapshot.id) || {}).map(([key, bucket]) => [key, {
      q: Math.max(0, bucket.q),
      tx: Math.max(0, bucket.tx),
    }]));
    const liveToday = data.reorderStats?.days?.[todayKey];
    if (liveToday) rebuilt[todayKey] = liveToday;
    operations.push((batch) => batch.update(snapshot.ref, {
      reorderStats: {
        schemaVersion: SCHEMA_VERSION,
        days: rebuilt,
        stockoutAt: Number(data.stock || 0) <= 0 ? (data.reorderStats?.stockoutAt || Timestamp.fromDate(now)) : null,
        updatedAt: FieldValue.serverTimestamp(),
      },
    }));
  });

  suppliersSnap.docs.forEach((snapshot) => {
    const total = totalFor(snapshot.id);
    const days = { ...(supplierDays.get(snapshot.id) || {}) };
    const liveToday = snapshot.data().reorderSummary?.days?.[todayKey];
    if (liveToday) days[todayKey] = liveToday;
    operations.push((batch) => batch.update(snapshot.ref, {
      reorderSummary: {
        schemaVersion: SCHEMA_VERSION,
        totalPurchaseAmount: total.purchaseAmount,
        totalPurchaseCount: total.purchaseCount,
        totalPaidAmount: total.paidAmount,
        totalPaymentCount: total.paymentCount,
        days,
        updatedAt: FieldValue.serverTimestamp(),
      },
    }));
    operations.push((batch) => batch.set(db.collection("supplier_catalogs").doc(snapshot.id), {
      supplierId: snapshot.id,
      schemaVersion: SCHEMA_VERSION,
      products: catalogs.get(snapshot.id) || {},
      updatedAt: FieldValue.serverTimestamp(),
    }));
  });
  operations.push((batch) => batch.set(db.collection("stats_meta").doc("reorder_assistant"), {
    schemaVersion: SCHEMA_VERSION,
    completedAt: FieldValue.serverTimestamp(),
    completedBy: adminUid,
    rangeStart: Timestamp.fromDate(start),
    rangeEnd: Timestamp.fromDate(end),
    counts: {
      products: productsSnap.size,
      suppliers: suppliersSnap.size,
      sales: salesSnap.size,
      refunds: refundsSnap.size,
      purchases: purchasesSnap.size,
      payments: paymentsSnap.size,
      writes: operations.length,
    },
  }, { merge: true }));
  await commitInChunks(operations);
  return { updatedProducts: productsSnap.size, updatedSuppliers: suppliersSnap.size, catalogs: suppliersSnap.size, writes: operations.length };
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requireActiveAdmin(request.headers.get("authorization"));
    const body = await request.json();
    if (body?.action === "analyze") return NextResponse.json(await analyze());
    if (body?.action === "run" && body?.confirm === true) return NextResponse.json(await runBackfill(admin.uid));
    return jsonError(400, "Geçersiz işlem veya açık onay eksik");
  } catch (error) {
    if (error instanceof AuthError) return jsonError(error.status, error.message);
    console.error("Reorder stats maintenance error:", error);
    return jsonError(500, error instanceof Error ? error.message : "Bakım işlemi başarısız");
  }
}
