import { FieldValue, Timestamp, type Firestore, type Transaction } from "firebase-admin/firestore"
import {
  buildSaleItems,
  resolveQuantity,
  type LineMatch,
  type NormalizedOrder,
  type OnlineOrder,
  type OnlineOrderLine,
  type ProductLink,
} from "../online-orders/core.ts"
import { PLATFORMS, type OnlinePlatform } from "../online-orders/platforms.ts"
import {
  DAILY_PRODUCT_STATS_COLLECTION,
  DAILY_PRODUCT_STATS_NUMBER_FIELDS,
  DAILY_STATS_COLLECTION,
  DAILY_STATS_NUMBER_FIELDS,
  DAILY_STATS_SCHEMA_VERSION,
  calculateProductRefundDeltas,
  calculateProductSaleDeltas,
  calculateRefundDailyDelta,
  calculateSaleDailyDelta,
} from "../stats/daily-stats-core.ts"

export const ONLINE_ORDERS = "online_orders"
export const PRODUCT_LINKS = "online_product_links"
/** Ürünlerin platformlardaki ilanlarına elle yapılan eşleştirme */
export const LISTING_LINKS = "online_listing_links"
const DAY_MS = 86_400_000
const SYNC_INTERVAL_MS = 45_000
const LEASE_MS = 90_000

export class OrderActionError extends Error {}

export const idOf = (platform: OnlinePlatform, key: string) => `${PLATFORMS[platform].idPrefix}_${key}`
const orderRef = (db: Firestore, id: string) => db.collection(ONLINE_ORDERS).doc(id)
const linkRef = (db: Firestore, platform: OnlinePlatform, barcode: string) =>
  db.collection(PRODUCT_LINKS).doc(idOf(platform, encodeURIComponent(barcode)))
const stateRef = (db: Firestore, platform: OnlinePlatform) => db.doc(`integration_state/${PLATFORMS[platform].idPrefix}`)

// Sunucu UTC'de çalıştığı için gün, mağazanın saat dilimine göre açıkça hesaplanır.
const istanbulDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit",
})
export const storeDayId = (date: Date) => istanbulDay.format(date)

function writeStats(
  tx: Transaction,
  db: Firestore,
  dailyDay: string,
  daily: Record<string, number>,
  productDay: string,
  products: Map<string, Record<string, any>>
) {
  const increments = (fields: readonly string[], delta: Record<string, any>) =>
    Object.fromEntries(
      fields.filter((field) => Math.abs(delta[field]) > 0.000001).map((field) => [field, FieldValue.increment(delta[field])])
    )
  const base = { schemaVersion: DAILY_STATS_SCHEMA_VERSION, updatedAt: FieldValue.serverTimestamp() }

  tx.set(
    db.collection(DAILY_STATS_COLLECTION).doc(dailyDay),
    { dayId: dailyDay, ...base, ...increments(DAILY_STATS_NUMBER_FIELDS, daily) },
    { merge: true }
  )
  products.forEach((delta, productId) => {
    tx.set(
      db.collection(DAILY_PRODUCT_STATS_COLLECTION).doc(`${productDay}_${productId}`),
      {
        dayId: productDay, productId, productName: delta.productName, ...base,
        ...increments(DAILY_PRODUCT_STATS_NUMBER_FIELDS, delta),
      },
      { merge: true }
    )
  })
}

/** Stok ve sipariş önerisi istatistiklerini birlikte günceller (soldDelta satışta +, iptalde -). */
function stockUpdate(currentStock: number, soldDelta: number, transactions: number, soldAt: Date) {
  const day = `d${storeDayId(soldAt).replaceAll("-", "")}`
  const nextStock = currentStock - soldDelta
  const update: Record<string, any> = {
    stock: FieldValue.increment(-soldDelta),
    updatedAt: FieldValue.serverTimestamp(),
    "reorderStats.schemaVersion": 1,
    "reorderStats.updatedAt": FieldValue.serverTimestamp(),
    [`reorderStats.days.${day}.q`]: FieldValue.increment(soldDelta),
  }
  if (transactions !== 0) update[`reorderStats.days.${day}.tx`] = FieldValue.increment(transactions)
  if (currentStock > 0 && nextStock <= 0) update["reorderStats.stockoutAt"] = FieldValue.serverTimestamp()
  if (currentStock <= 0 && nextStock > 0) update["reorderStats.stockoutAt"] = null
  return update
}

export const isActive = (data: any) => !!data && data.isDeleted !== true && data.isArchived !== true

/** Barkodun yazılmış olabileceği biçimler: platformlar başına sıfır ekleyebiliyor. */
export function barcodeForms(barcodes: string[]): string[] {
  const forms = barcodes.flatMap((barcode) => {
    if (!/^\d{8,}$/.test(barcode)) return [barcode]
    const digits = barcode.replace(/^0+/, "")
    return [barcode, digits, digits.padStart(13, "0")]
  })
  return Array.from(new Set(forms))
}

/** Her satırı kayıtlı eşleşmeyle, yoksa elle eşleştirilen ilanla, o da yoksa barkodla bulur. Birden fazla ürün çıkarsa seçim kullanıcıya kalır. */
async function matchLine(tx: Transaction, db: Firestore, platform: OnlinePlatform, line: OnlineOrderLine): Promise<LineMatch | null> {
  const link = (await tx.get(linkRef(db, platform, line.barcode))).data() as ProductLink | undefined
  if (link) {
    const product = (await tx.get(db.collection("products").doc(link.productId))).data()
    if (isActive(product)) return { productId: link.productId, quantity: resolveQuantity(line, product!, link) }
  }
  // Firestore bu sorgularda en fazla 30 değer alır.
  const barcodes = barcodeForms([line.barcode, ...(line.otherBarcodes ?? [])]).slice(0, 30)
  const listed = (await tx.get(db.collection(LISTING_LINKS).where("codes", "array-contains-any", barcodes))).docs
    .map((doc) => doc.data()).filter((data) => data.platform === platform)
  if (listed.length === 1) {
    const product = (await tx.get(db.collection("products").doc(listed[0].productId))).data()
    if (isActive(product)) return { productId: listed[0].productId, quantity: resolveQuantity(line, product!) }
  }
  const found = (await tx.get(db.collection("products").where("barcode", "in", barcodes))).docs.filter((doc) => isActive(doc.data()))
  return found.length === 1 ? { productId: found[0].id, quantity: resolveQuantity(line, found[0].data()) } : null
}

/** Siparişi kullanıcının onayına sunar. Satış ancak onaydan sonra yazılır. */
async function savePending(tx: Transaction, db: Firestore, order: NormalizedOrder) {
  const matches: Array<LineMatch | null> = []
  for (const line of order.lines) matches.push(await matchLine(tx, db, order.platform, line))

  tx.set(orderRef(db, idOf(order.platform, order.packageId)), {
    platform: order.platform,
    state: "pending",
    packageId: order.packageId,
    orderNumber: order.orderNumber,
    customerName: order.customerName,
    status: order.status,
    orderedAt: Timestamp.fromDate(order.orderedAt),
    lines: order.lines,
    matches,
    gross: order.gross,
    customerPaid: order.customerPaid,
    contentKey: order.contentKey,
    notice: null,
    updatedAt: FieldValue.serverTimestamp(),
  })
}

export interface Approval {
  /** Kullanıcının gördüğü içerik; bu arada sipariş değiştiyse onay geçersizdir */
  contentKey: string
  /** Sipariş satırlarıyla aynı sırada */
  lines: Array<{ productId: string; quantity: number }>
  /** Komisyon düşülmüş, kasaya giren tutar */
  net: number
}

async function approveInTransaction(tx: Transaction, db: Firestore, id: string, order: any, approval: Approval, userId: string) {
  const lines = order.lines as OnlineOrderLine[]
  const platform = order.platform as OnlinePlatform
  if (approval.contentKey !== order.contentKey || approval.lines.length !== lines.length) {
    throw new OrderActionError("Siparişin içeriği bu arada değişti. Yeniden kontrol edin.")
  }
  if (order.gross > 0 && approval.net > order.gross) {
    throw new OrderActionError("Kasaya girecek tutar platform tutarından büyük olamaz")
  }

  const products = new Map<string, any>()
  for (const productId of new Set(approval.lines.map((line) => line.productId))) {
    const product = (await tx.get(db.collection("products").doc(productId))).data()
    if (!isActive(product)) throw new OrderActionError("Seçilen ürün artık panelde yok. Başka ürün seçin.")
    products.set(productId, { ...product, id: productId, stock: Number(product!.stock || 0) })
  }

  const items = buildSaleItems(
    lines,
    approval.lines.map(({ productId, quantity }) => ({ product: products.get(productId), quantity })),
    approval.net
  )
  for (const item of items) {
    const { stock } = products.get(item.productId)
    if (item.quantity > stock) {
      throw new OrderActionError(`Yetersiz stok: ${item.productName} (mevcut ${stock}, istenen ${item.quantity})`)
    }
  }

  lines.forEach((line, index) => {
    const { productId, quantity } = approval.lines[index]
    // Gramajı siparişe göre değişen üründe yalnızca eşleşme hatırlanır, miktar hatırlanmaz.
    tx.set(linkRef(db, platform, line.barcode), { productId, unitsPerItem: line.weightKg === null ? quantity / line.itemCount : null })
  })

  const orderedAt: Date = order.orderedAt.toDate()
  const day = storeDayId(orderedAt)
  const saleRef = db.collection("sales").doc(id)
  const sale = {
    items,
    totalAmount: approval.net,
    paymentType: "card",
    customerId: null,
    customerName: order.customerName || null,
    status: "completed",
    timestamp: order.orderedAt,
    userId,
    channel: platform,
    channelNote: null,
    onlineOrderNumber: order.orderNumber,
    commissionRate: order.gross > 0 ? Number((1 - approval.net / order.gross).toFixed(4)) : null,
    productIds: items.map((item) => item.productId),
    isDeleted: false,
  }

  tx.set(saleRef, sale)
  writeStats(tx, db, day, calculateSaleDailyDelta(sale as any), day, calculateProductSaleDeltas(sale as any))
  items.forEach((item) =>
    tx.update(db.collection("products").doc(item.productId), stockUpdate(products.get(item.productId).stock, item.quantity, 1, orderedAt))
  )
  tx.update(orderRef(db, id), {
    state: "recorded", notice: null, saleId: saleRef.id, net: approval.net, approvedBy: userId, updatedAt: FieldValue.serverTimestamp(),
  })
}

/** İptal edilen siparişin satışını, paneldeki iade kaydıyla aynı biçimde geri alır. */
async function reverseInTransaction(tx: Transaction, db: Firestore, id: string, order: any, status: string, now: Date) {
  const ref = orderRef(db, id)
  const platform = PLATFORMS[order.platform as OnlinePlatform]
  const done = { state: "cancelled", status, notice: null, updatedAt: FieldValue.serverTimestamp() }
  if (!order.saleId || order.state !== "recorded") {
    tx.update(ref, done)
    return
  }

  const saleRef = db.collection("sales").doc(order.saleId)
  const sale = (await tx.get(saleRef)).data()
  if (!sale || sale.refunded || sale.isDeleted) {
    tx.update(ref, done)
    return
  }

  const saleItems = sale.items as any[]
  const productDocs = await Promise.all(
    Array.from(new Set(saleItems.map((item) => String(item.productId)))).map((id) => tx.get(db.collection("products").doc(id)))
  )
  const soldAt: Date = sale.timestamp.toDate()
  const refundedAt = Timestamp.fromDate(now)
  const refund = {
    saleId: order.saleId,
    items: saleItems.map((item) => ({
      productId: item.productId, productName: item.productName, quantity: item.quantity,
      unitPrice: item.unitPrice, unitCost: item.unitCost, total: item.subtotal,
    })),
    productIds: saleItems.map((item) => item.productId),
    totalAmount: sale.totalAmount,
    refundedBy: platform.systemUser,
    refundedAt,
    reason: `${platform.label} siparişi iptal oldu (${order.orderNumber})`,
    originalSale: { customerId: null, customerName: null, paymentType: sale.paymentType },
  }

  tx.set(db.collection("refunds").doc(id), refund)
  writeStats(tx, db, storeDayId(now), calculateRefundDailyDelta(refund as any), storeDayId(soldAt), calculateProductRefundDeltas(refund as any))
  tx.update(saleRef, {
    refunded: true,
    refundedAt,
    refundedBy: platform.systemUser,
    refundedItems: refund.items.map(({ productId, quantity }) => ({ productId, quantity })),
    refundedAmount: sale.totalAmount,
  })
  productDocs.forEach((product) => {
    if (!product.exists) return
    const quantity = saleItems.filter((item) => item.productId === product.id).reduce((sum, item) => sum + item.quantity, 0)
    tx.update(product.ref, stockUpdate(Number(product.data()!.stock || 0), -quantity, -1, soldAt))
  })
  tx.update(ref, done)
}

type ProcessResult = "pending" | "cancelled" | "unchanged"

/** Siparişi bir kez işler; aynı bildirim tekrar gelse de sonuç değişmez. */
export async function processOrder(db: Firestore, order: NormalizedOrder, now = new Date()): Promise<ProcessResult> {
  return db.runTransaction(async (tx) => {
    const id = idOf(order.platform, order.packageId)
    const ref = orderRef(db, id)
    const existing = (await tx.get(ref)).data()

    if (!existing) {
      const ignored: string[] = (await tx.get(stateRef(db, order.platform))).data()?.ignoredOrders || []
      if (ignored.includes(order.orderNumber)) return "unchanged"
      if (order.phase !== "active") {
        // Bildirimler sırasız gelebilir: iptalden sonra ulaşan eski "hazır" bildirimi siparişi geri getirmesin.
        tx.set(ref, {
          platform: order.platform, state: "cancelled", packageId: order.packageId, orderNumber: order.orderNumber,
          status: order.status, notice: null, updatedAt: FieldValue.serverTimestamp(),
        })
        return "unchanged"
      }
      if (order.lines.length === 0) return "unchanged"
      await savePending(tx, db, order)
      return "pending"
    }
    if (existing.state === "cancelled" || existing.state === "dismissed") return "unchanged"
    if (order.phase === "reversed") {
      await reverseInTransaction(tx, db, id, existing, order.status, now)
      return "cancelled"
    }
    const update: Record<string, any> = { status: order.status, phase: order.phase, updatedAt: FieldValue.serverTimestamp() }
    if (order.phase === "returned") {
      if (existing.phase !== "returned") {
        update.notice = existing.state === "pending"
          ? "Müşteri iade etti veya teslimatta iptal oldu. Ürün geri geldiyse siparişi atlayın."
          : "Müşteri iade etti veya teslimatta iptal oldu. Ürün geri geldiyse satışı iade alın."
      }
    } else if (existing.phase === "returned") {
      return "unchanged"
    } else if (existing.state === "pending") {
      if (order.lines.length === 0) return "unchanged"
      await savePending(tx, db, order)
      return "pending"
    } else if (order.contentKey !== existing.contentKey) {
      update.notice = "Siparişin içeriği sonradan değişti. Kayıtlı satışı kontrol edin."
      update.contentKey = order.contentKey
    }
    tx.update(ref, update)
    return "unchanged"
  })
}

/** Platformun kendiliğinden gönderdiği siparişi işler. İptaller, açık ekranlara bildirilmek üzere sayılır. */
export async function receiveOrder(db: Firestore, order: NormalizedOrder, now = new Date()) {
  const result = await processOrder(db, order, now)
  if (result === "cancelled") {
    await stateRef(db, order.platform).set({ unreportedCancellations: FieldValue.increment(1) }, { merge: true })
  }
  return result
}

/** Kendiliğinden gelen iptallerin sayısını bir kez verir ve sıfırlar. */
export async function takeCancellations(db: Firestore, platform: OnlinePlatform): Promise<number> {
  return db.runTransaction(async (tx) => {
    const count = Number((await tx.get(stateRef(db, platform))).data()?.unreportedCancellations || 0)
    if (count > 0) tx.set(stateRef(db, platform), { unreportedCancellations: 0 }, { merge: true })
    return count
  })
}

/** Onay bekleyen siparişler ve satışı kontrol edilmesi gerekenler, eskiden yeniye */
export async function listOpenOrders(db: Firestore): Promise<OnlineOrder[]> {
  const orders = db.collection(ONLINE_ORDERS)
  const [pending, notices] = await Promise.all([
    orders.where("state", "==", "pending").get(),
    orders.where("notice", ">", "").get(),
  ])
  // Uyarısı olan bekleyen sipariş iki listede de çıkar.
  const docs = new Map([...pending.docs, ...notices.docs].map((doc) => [doc.id, doc.data()]))
  return Array.from(docs, ([id, data]) => ({
    id, platform: data.platform, packageId: data.packageId, orderNumber: data.orderNumber,
    customerName: data.customerName || null, state: data.state, orderedAt: data.orderedAt.toMillis(),
    lines: data.lines, matches: data.matches || [], gross: data.gross, customerPaid: data.customerPaid ?? null,
    contentKey: data.contentKey, notice: data.notice || null, saleId: data.saleId || null,
  })).sort((a, b) => a.orderedAt - b.orderedAt)
}

export interface SyncResult {
  skipped: boolean
  firstRun: boolean
  cancelled: number
  failed: number
}

/**
 * Yeni siparişleri çeker ve işler. Aynı anda birden fazla ekran açık olsa da tek eşitleme çalışır.
 * İlk çalışmada mevcut siparişler yalnızca işaretlenir: elle girilmiş satışlar ikinci kez yazılmaz.
 */
export async function syncOrders(
  db: Firestore,
  platform: OnlinePlatform,
  fetchOrders: (since: Date, now: Date) => Promise<Array<NormalizedOrder | null>>,
  now = new Date(),
  intervalMs = SYNC_INTERVAL_MS
): Promise<SyncResult> {
  const syncState = stateRef(db, platform)
  const lease = await db.runTransaction(async (tx) => {
    const state = (await tx.get(syncState)).data() || {}
    if (Number(state.nextSyncAt || 0) > now.getTime()) return { state, acquired: false }
    tx.set(syncState, { nextSyncAt: now.getTime() + LEASE_MS }, { merge: true })
    return { state, acquired: true }
  })
  const state = lease.state
  const result: SyncResult = {
    skipped: !lease.acquired, firstRun: !state.lastSyncAt, cancelled: 0, failed: 0,
  }
  if (!lease.acquired) return result

  try {
    // Panel günlerce kapalı kaldıysa pencere son eşitlemeye kadar uzar.
    const since = new Date(Math.min(now.getTime() - 3 * DAY_MS, state.lastSyncAt ? state.lastSyncAt - DAY_MS : Infinity))
    const orders = (await fetchOrders(since, now)).filter((order): order is NormalizedOrder => order !== null)

    const seen: Record<string, string> = {}
    if (!result.firstRun) {
      // Önce iptaller: bölünen paketin stoğu, yerine gelen pakete yetişsin.
      const isReversed = (order: NormalizedOrder) => Number(order.phase === "reversed")
      orders.sort((a, b) => isReversed(b) - isReversed(a) || a.orderedAt.getTime() - b.orderedAt.getTime())

      for (const order of orders) {
        const key = `${order.status}#${order.contentKey}`
        if (state.seen?.[order.packageId] !== key) {
          try {
            const outcome = await processOrder(db, order, now)
            if (outcome === "cancelled") result.cancelled += 1
          } catch (error) {
            // seen'e eklenmediği için bir sonraki eşitlemede yeniden denenir.
            console.error(`${PLATFORMS[platform].label} order failed:`, order.packageId, error)
            result.failed += 1
            continue
          }
        }
        seen[order.packageId] = key
      }
    }

    await syncState.update({
      lastSyncAt: now.getTime(),
      nextSyncAt: now.getTime() + intervalMs,
      seen,
      ...(result.firstRun && orders.length > 0 ? { ignoredOrders: FieldValue.arrayUnion(...orders.map((order) => order.orderNumber)) } : {}),
      ...(result.firstRun ? { startedAt: now.getTime() } : {}),
      lastError: null,
    })
    return result
  } catch (error) {
    await syncState.set(
      { nextSyncAt: now.getTime() + SYNC_INTERVAL_MS, lastError: error instanceof Error ? error.message : "Bilinmeyen hata" },
      { merge: true }
    )
    throw error
  }
}

export type OrderAction = ({ action: "approve" } & Approval) | { action: "dismiss" } | { action: "acknowledge" }

export async function applyOrderAction(db: Firestore, id: string, input: OrderAction, userId: string) {
  const ref = orderRef(db, id)

  await db.runTransaction(async (tx) => {
    const order = (await tx.get(ref)).data()
    if (!order) throw new OrderActionError("Sipariş bulunamadı")

    if (input.action === "acknowledge") {
      tx.update(ref, { notice: null, updatedAt: FieldValue.serverTimestamp() })
      return
    }
    if (order.state !== "pending") throw new OrderActionError("Bu sipariş artık onay beklemiyor")

    if (input.action === "dismiss") {
      tx.update(ref, { state: "dismissed", notice: null, dismissedBy: userId, updatedAt: FieldValue.serverTimestamp() })
      tx.set(stateRef(db, order.platform), { ignoredOrders: FieldValue.arrayUnion(order.orderNumber) }, { merge: true })
      return
    }
    await approveInTransaction(tx, db, id, order, input, userId)
  })
}
