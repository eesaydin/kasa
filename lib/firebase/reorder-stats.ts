import {
  doc,
  deleteField,
  getDoc,
  increment,
  serverTimestamp,
  type Firestore,
} from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import {
  getLocalDayKey,
  aggregateReorderChanges,
  REORDER_STATS_SCHEMA_VERSION,
} from "@/lib/reorder/core";
import type { SupplierCatalog } from "@/types";
import type { ProductReorderStats } from "@/types";

export const SUPPLIER_CATALOGS_COLLECTION = "supplier_catalogs";

type StatsWriter = {
  set: (ref: any, data: any, options?: any) => any;
};

export function buildProductReorderUpdate({
  date = new Date(),
  quantityDelta = 0,
  transactionDelta = 0,
  currentStock,
  stockDelta = 0,
  existingStats,
}: {
  date?: Date;
  quantityDelta?: number;
  transactionDelta?: number;
  currentStock?: number;
  stockDelta?: number;
  existingStats?: ProductReorderStats;
}) {
  const dayKey = getLocalDayKey(date);
  const update: Record<string, any> = {
    "reorderStats.schemaVersion": REORDER_STATS_SCHEMA_VERSION,
    "reorderStats.updatedAt": serverTimestamp(),
  };

  if (Math.abs(quantityDelta) > 0.000001) {
    update[`reorderStats.days.${dayKey}.q`] = increment(quantityDelta);
  }
  if (transactionDelta !== 0) {
    update[`reorderStats.days.${dayKey}.tx`] = increment(transactionDelta);
  }

  if (currentStock !== undefined) {
    const nextStock = currentStock + stockDelta;
    if (currentStock > 0 && nextStock <= 0) {
      update["reorderStats.stockoutAt"] = serverTimestamp();
    } else if (currentStock <= 0 && nextStock > 0) {
      update["reorderStats.stockoutAt"] = null;
    }
  }

  const cutoff = new Date(date);
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setDate(cutoff.getDate() - 119);
  const expiredDay = new Date(cutoff);
  expiredDay.setDate(expiredDay.getDate() - 1);
  update[`reorderStats.days.${getLocalDayKey(expiredDay)}`] = deleteField();
  Object.keys(existingStats?.days || {}).forEach((key) => {
    const raw = key.startsWith("d") ? key.slice(1) : key;
    const parsed = new Date(
      Number(raw.slice(0, 4)),
      Number(raw.slice(4, 6)) - 1,
      Number(raw.slice(6, 8))
    );
    if (!Number.isNaN(parsed.getTime()) && parsed < cutoff) {
      update[`reorderStats.days.${key}`] = deleteField();
    }
  });

  return update;
}

export function buildProductReorderChangeUpdate({
  changes,
  currentStock,
  stockDelta = 0,
  existingStats,
}: {
  changes: Array<{ date: Date; quantityDelta?: number; transactionDelta?: number }>;
  currentStock?: number;
  stockDelta?: number;
  existingStats?: ProductReorderStats;
}) {
  const aggregated = aggregateReorderChanges(changes);

  const referenceDate = changes[changes.length - 1]?.date || new Date();
  const update = buildProductReorderUpdate({
    date: referenceDate,
    currentStock,
    stockDelta,
    existingStats,
  });
  Object.entries(aggregated).forEach(([key, value]) => {
    if (Math.abs(value.q) > 0.000001) {
      update[`reorderStats.days.${key}.q`] = increment(value.q);
    }
    if (value.tx !== 0) {
      update[`reorderStats.days.${key}.tx`] = increment(value.tx);
    }
  });
  return update;
}

export function buildSupplierActivityUpdate({
  date = new Date(),
  purchaseAmountDelta = 0,
  purchaseCountDelta = 0,
  paymentAmountDelta = 0,
  paymentCountDelta = 0,
}: {
  date?: Date;
  purchaseAmountDelta?: number;
  purchaseCountDelta?: number;
  paymentAmountDelta?: number;
  paymentCountDelta?: number;
}) {
  const dayKey = getLocalDayKey(date);
  const update: Record<string, any> = {
    "reorderSummary.schemaVersion": REORDER_STATS_SCHEMA_VERSION,
    "reorderSummary.updatedAt": serverTimestamp(),
  };
  const expiredDay = new Date(date);
  expiredDay.setHours(0, 0, 0, 0);
  expiredDay.setDate(expiredDay.getDate() - 120);
  update[`reorderSummary.days.${getLocalDayKey(expiredDay)}`] = deleteField();
  const add = (path: string, value: number) => {
    if (Math.abs(value) > 0.000001) update[path] = increment(value);
  };
  add("reorderSummary.totalPurchaseAmount", purchaseAmountDelta);
  add("reorderSummary.totalPurchaseCount", purchaseCountDelta);
  add("reorderSummary.totalPaidAmount", paymentAmountDelta);
  add("reorderSummary.totalPaymentCount", paymentCountDelta);
  add(`reorderSummary.days.${dayKey}.purchaseAmount`, purchaseAmountDelta);
  add(`reorderSummary.days.${dayKey}.purchaseCount`, purchaseCountDelta);
  add(`reorderSummary.days.${dayKey}.paymentAmount`, paymentAmountDelta);
  add(`reorderSummary.days.${dayKey}.paymentCount`, paymentCountDelta);
  return update;
}

export function setSupplierCatalogPurchase(
  writer: StatsWriter,
  supplierId: string,
  purchaseId: string,
  items: Array<{ productId: string; productName: string; quantity: number; unitCost: number }>,
  options: { firestore?: Firestore; date?: Date; countDelta?: number } = {}
) {
  const firestore = options.firestore || db;
  const countDelta = options.countDelta ?? 1;
  const products: Record<string, any> = {};
  items.forEach((item) => {
    products[item.productId] = {
      productId: item.productId,
      productName: item.productName,
      lastPurchaseId: purchaseId,
      lastPurchaseAt: options.date || serverTimestamp(),
      lastQuantity: item.quantity,
      lastUnitCost: item.unitCost,
      purchaseCount: increment(countDelta),
      needsRepair: false,
    };
  });
  writer.set(doc(firestore, SUPPLIER_CATALOGS_COLLECTION, supplierId), {
    supplierId,
    schemaVersion: REORDER_STATS_SCHEMA_VERSION,
    products,
    updatedAt: serverTimestamp(),
  }, { merge: true });
}

export function markSupplierCatalogProductsForRepair(
  writer: StatsWriter,
  supplierId: string,
  productIds: string[],
  options: { firestore?: Firestore } = {}
) {
  const products = Object.fromEntries(productIds.map((productId) => [productId, { needsRepair: true }]));
  writer.set(doc(options.firestore || db, SUPPLIER_CATALOGS_COLLECTION, supplierId), {
    supplierId,
    schemaVersion: REORDER_STATS_SCHEMA_VERSION,
    products,
    updatedAt: serverTimestamp(),
  }, { merge: true });
}

export async function getSupplierCatalog(supplierId: string): Promise<SupplierCatalog | null> {
  const snapshot = await getDoc(doc(db, SUPPLIER_CATALOGS_COLLECTION, supplierId));
  if (!snapshot.exists()) return null;
  return { id: snapshot.id, ...snapshot.data() } as SupplierCatalog;
}
