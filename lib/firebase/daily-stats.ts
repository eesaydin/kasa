import {
  collection,
  doc,
  documentId,
  getDoc,
  getDocs,
  increment,
  query,
  serverTimestamp,
  where,
  type Firestore,
} from "firebase/firestore"
import { db } from "@/lib/firebase/config"
import {
  fetchRawDailyProductStatsForDayIds,
  fetchRawDailyStatsForDayIds,
} from "@/lib/firebase/daily-stats-raw"
import {
  DAILY_PRODUCT_STATS_COLLECTION,
  DAILY_PRODUCT_STATS_NUMBER_FIELDS,
  DAILY_STATS_COLLECTION,
  DAILY_STATS_META_ID,
  DAILY_STATS_NUMBER_FIELDS,
  DAILY_STATS_SCHEMA_VERSION,
  STATS_META_COLLECTION,
  addDailyDelta,
  calculateCustomerPaymentDailyDelta,
  calculateExpenseDailyDelta,
  calculateManualDebtDailyDelta,
  calculateProductRefundDeltas,
  calculateProductSaleDeltas,
  calculateRefundDailyDelta,
  calculateSaleDailyDelta,
  calculateSupplierPaymentDailyDelta,
  emptyDailyStats,
  emptyDailyStatsNumbers,
  getDateRangeDayIds,
  getStatsDayId,
  type CustomerPaymentStatsLike,
  type DailyProductStatsDoc,
  type DailyProductStatsNumbers,
  type DailyStatsDoc,
  type DailyStatsNumbers,
  type ExpenseStatsLike,
  type ManualDebtStatsLike,
  type RefundStatsLike,
  type SaleStatsLike,
  type StatsMeta,
  type SupplierPaymentStatsLike,
} from "@/lib/stats/daily-stats-core"
type StatsWriter = {
  set: (ref: any, data: any, options?: any) => any
}

function hasAnyDailyDelta(delta: DailyStatsNumbers) {
  return DAILY_STATS_NUMBER_FIELDS.some((field) => Math.abs(delta[field]) > 0.000001)
}

function hasAnyProductDelta(delta: DailyProductStatsNumbers) {
  return DAILY_PRODUCT_STATS_NUMBER_FIELDS.some((field) => Math.abs(delta[field]) > 0.000001)
}

function setIncrementingDailyStats(writer: StatsWriter, firestore: Firestore, dayId: string, delta: DailyStatsNumbers) {
  if (!hasAnyDailyDelta(delta)) return

  const statsRef = doc(firestore, DAILY_STATS_COLLECTION, dayId)
  const updateData: Record<string, any> = {
    dayId,
    schemaVersion: DAILY_STATS_SCHEMA_VERSION,
    updatedAt: serverTimestamp(),
  }

  DAILY_STATS_NUMBER_FIELDS.forEach((field) => {
    if (Math.abs(delta[field]) > 0.000001) {
      updateData[field] = increment(delta[field])
    }
  })

  writer.set(statsRef, updateData, { merge: true })
}

function setIncrementingProductStats(
  writer: StatsWriter,
  firestore: Firestore,
  dayId: string,
  productId: string,
  productName: string,
  delta: DailyProductStatsNumbers
) {
  if (!productId || !hasAnyProductDelta(delta)) return

  const statsRef = doc(firestore, DAILY_PRODUCT_STATS_COLLECTION, `${dayId}_${productId}`)
  const updateData: Record<string, any> = {
    dayId,
    productId,
    productName,
    schemaVersion: DAILY_STATS_SCHEMA_VERSION,
    updatedAt: serverTimestamp(),
  }

  DAILY_PRODUCT_STATS_NUMBER_FIELDS.forEach((field) => {
    if (Math.abs(delta[field]) > 0.000001) {
      updateData[field] = increment(delta[field])
    }
  })

  writer.set(statsRef, updateData, { merge: true })
}

function addProductDeltas(
  writer: StatsWriter,
  firestore: Firestore,
  dayId: string,
  deltas: Map<string, DailyProductStatsNumbers & { productName: string }>
) {
  deltas.forEach((delta, productId) => {
    setIncrementingProductStats(writer, firestore, dayId, productId, delta.productName, delta)
  })
}

function mergeDailyDelta(
  target: Map<string, DailyStatsNumbers>,
  dayId: string,
  delta: DailyStatsNumbers
) {
  const current = target.get(dayId) || emptyDailyStatsNumbers()
  addDailyDelta(current, delta)
  target.set(dayId, current)
}

function mergeProductDelta(
  target: Map<string, DailyProductStatsNumbers & { dayId: string; productId: string; productName: string }>,
  dayId: string,
  productId: string,
  delta: DailyProductStatsNumbers & { productName: string }
) {
  const key = `${dayId}_${productId}`
  const current = target.get(key) || {
    dayId,
    productId,
    productName: delta.productName,
    ...{
      quantitySold: 0,
      totalRevenue: 0,
      totalCost: 0,
      totalProfit: 0,
      totalDiscount: 0,
    },
  }

  DAILY_PRODUCT_STATS_NUMBER_FIELDS.forEach((field) => {
    current[field] += delta[field]
  })
  current.productName = delta.productName || current.productName
  target.set(key, current)
}

function flushDailyDeltas(
  writer: StatsWriter,
  firestore: Firestore,
  deltas: Map<string, DailyStatsNumbers>
) {
  deltas.forEach((delta, dayId) => setIncrementingDailyStats(writer, firestore, dayId, delta))
}

function flushProductDeltas(
  writer: StatsWriter,
  firestore: Firestore,
  deltas: Map<string, DailyProductStatsNumbers & { dayId: string; productId: string; productName: string }>
) {
  deltas.forEach((delta) => {
    setIncrementingProductStats(writer, firestore, delta.dayId, delta.productId, delta.productName, delta)
  })
}

export function addSaleStatsToWriter(
  writer: StatsWriter,
  sale: SaleStatsLike,
  options: { firestore?: Firestore; date?: Date; factor?: number } = {}
) {
  const firestore = options.firestore || db
  const factor = options.factor ?? 1
  const dayId = getStatsDayId(options.date || sale.timestamp || sale.createdAt || new Date())

  setIncrementingDailyStats(writer, firestore, dayId, calculateSaleDailyDelta(sale, factor))
  addProductDeltas(writer, firestore, dayId, calculateProductSaleDeltas(sale, factor))
}

export function addSaleStatsChangeToWriter(
  writer: StatsWriter,
  oldSale: SaleStatsLike,
  newSale: SaleStatsLike,
  options: { firestore?: Firestore } = {}
) {
  const firestore = options.firestore || db
  const dailyDeltas = new Map<string, DailyStatsNumbers>()
  const productDeltas = new Map<string, DailyProductStatsNumbers & { dayId: string; productId: string; productName: string }>()
  const oldDayId = getStatsDayId(oldSale.timestamp || oldSale.createdAt || new Date())
  const newDayId = getStatsDayId(newSale.timestamp || newSale.createdAt || new Date())

  mergeDailyDelta(dailyDeltas, oldDayId, calculateSaleDailyDelta(oldSale, -1))
  mergeDailyDelta(dailyDeltas, newDayId, calculateSaleDailyDelta(newSale, 1))

  calculateProductSaleDeltas(oldSale, -1).forEach((delta, productId) => {
    mergeProductDelta(productDeltas, oldDayId, productId, delta)
  })
  calculateProductSaleDeltas(newSale, 1).forEach((delta, productId) => {
    mergeProductDelta(productDeltas, newDayId, productId, delta)
  })

  flushDailyDeltas(writer, firestore, dailyDeltas)
  flushProductDeltas(writer, firestore, productDeltas)
}

export function addRefundStatsToWriter(
  writer: StatsWriter,
  refund: RefundStatsLike,
  options: {
    firestore?: Firestore
    refundDate?: Date
    originalSaleDate?: Date
    factor?: number
  } = {}
) {
  const firestore = options.firestore || db
  const factor = options.factor ?? 1
  const refundDayId = getStatsDayId(options.refundDate || refund.refundedAt || new Date())
  const productDayId = getStatsDayId(options.originalSaleDate || options.refundDate || refund.refundedAt || new Date())

  setIncrementingDailyStats(writer, firestore, refundDayId, calculateRefundDailyDelta(refund, factor))
  addProductDeltas(writer, firestore, productDayId, calculateProductRefundDeltas(refund, factor))
}

export function addExpenseStatsToWriter(
  writer: StatsWriter,
  expense: ExpenseStatsLike,
  options: { firestore?: Firestore; date?: Date; factor?: number } = {}
) {
  const firestore = options.firestore || db
  const dayId = getStatsDayId(options.date || expense.timestamp || new Date())
  setIncrementingDailyStats(writer, firestore, dayId, calculateExpenseDailyDelta(expense, options.factor ?? 1))
}

export function addExpenseStatsChangeToWriter(
  writer: StatsWriter,
  oldExpense: ExpenseStatsLike,
  newExpense: ExpenseStatsLike,
  options: { firestore?: Firestore } = {}
) {
  const firestore = options.firestore || db
  const dailyDeltas = new Map<string, DailyStatsNumbers>()
  const oldDayId = getStatsDayId(oldExpense.timestamp || new Date())
  const newDayId = getStatsDayId(newExpense.timestamp || oldExpense.timestamp || new Date())

  mergeDailyDelta(dailyDeltas, oldDayId, calculateExpenseDailyDelta(oldExpense, -1))
  mergeDailyDelta(dailyDeltas, newDayId, calculateExpenseDailyDelta(newExpense, 1))
  flushDailyDeltas(writer, firestore, dailyDeltas)
}

export function addCustomerPaymentStatsToWriter(
  writer: StatsWriter,
  payment: CustomerPaymentStatsLike,
  options: { firestore?: Firestore; date?: Date; factor?: number } = {}
) {
  const firestore = options.firestore || db
  const dayId = getStatsDayId(options.date || payment.timestamp || new Date())
  setIncrementingDailyStats(writer, firestore, dayId, calculateCustomerPaymentDailyDelta(payment, options.factor ?? 1))
}

export function addSupplierPaymentStatsToWriter(
  writer: StatsWriter,
  payment: SupplierPaymentStatsLike,
  options: { firestore?: Firestore; date?: Date; factor?: number } = {}
) {
  const firestore = options.firestore || db
  const dayId = getStatsDayId(options.date || payment.timestamp || new Date())
  setIncrementingDailyStats(writer, firestore, dayId, calculateSupplierPaymentDailyDelta(payment, options.factor ?? 1))
}

export function addSupplierPaymentStatsChangeToWriter(
  writer: StatsWriter,
  oldPayment: SupplierPaymentStatsLike,
  newPayment: SupplierPaymentStatsLike,
  options: { firestore?: Firestore } = {}
) {
  const firestore = options.firestore || db
  const dailyDeltas = new Map<string, DailyStatsNumbers>()
  const oldDayId = getStatsDayId(oldPayment.timestamp || new Date())
  const newDayId = getStatsDayId(newPayment.timestamp || oldPayment.timestamp || new Date())

  mergeDailyDelta(dailyDeltas, oldDayId, calculateSupplierPaymentDailyDelta(oldPayment, -1))
  mergeDailyDelta(dailyDeltas, newDayId, calculateSupplierPaymentDailyDelta(newPayment, 1))
  flushDailyDeltas(writer, firestore, dailyDeltas)
}

export function addManualDebtStatsToWriter(
  writer: StatsWriter,
  entry: ManualDebtStatsLike,
  options: { firestore?: Firestore; date?: Date; factor?: number } = {}
) {
  const firestore = options.firestore || db
  const dayId = getStatsDayId(options.date || entry.timestamp || new Date())
  setIncrementingDailyStats(writer, firestore, dayId, calculateManualDebtDailyDelta(entry, options.factor ?? 1))
}

export function addManualDebtStatsChangeToWriter(
  writer: StatsWriter,
  oldEntry: ManualDebtStatsLike,
  newEntry: ManualDebtStatsLike,
  options: { firestore?: Firestore } = {}
) {
  const firestore = options.firestore || db
  const dailyDeltas = new Map<string, DailyStatsNumbers>()
  const oldDayId = getStatsDayId(oldEntry.timestamp || new Date())
  const newDayId = getStatsDayId(newEntry.timestamp || oldEntry.timestamp || new Date())

  mergeDailyDelta(dailyDeltas, oldDayId, calculateManualDebtDailyDelta(oldEntry, -1))
  mergeDailyDelta(dailyDeltas, newDayId, calculateManualDebtDailyDelta(newEntry, 1))
  flushDailyDeltas(writer, firestore, dailyDeltas)
}

export async function fetchStatsMeta(): Promise<StatsMeta | null> {
  const metaSnap = await getDoc(doc(db, STATS_META_COLLECTION, DAILY_STATS_META_ID))
  if (!metaSnap.exists()) return null
  return metaSnap.data() as StatsMeta
}

function isAfterBackfill(dayId: string, meta: StatsMeta | null) {
  return !!meta?.latestBackfilledDate && dayId > meta.latestBackfilledDate
}

export function logStatsSourceUsage({
  surface,
  collectionName,
  startDate,
  endDate,
  rawFallbackDayIds = [],
  missingDayIds = [],
  rowsReturned,
  isReliable,
}: {
  surface: string
  collectionName: typeof DAILY_STATS_COLLECTION | typeof DAILY_PRODUCT_STATS_COLLECTION
  startDate: Date
  endDate: Date
  rawFallbackDayIds?: string[]
  missingDayIds?: string[]
  rowsReturned?: number
  isReliable?: boolean
}) {
  const dayIds = getDateRangeDayIds(startDate, endDate)
  const rawFallbackSet = new Set(rawFallbackDayIds)
  const source =
    rawFallbackSet.size === 0
      ? collectionName
      : rawFallbackSet.size >= dayIds.length
        ? "raw"
        : `${collectionName}+raw`

  console.info("[KASA stats source]", {
    surface,
    collection: collectionName,
    source,
    range: {
      start: getStatsDayId(startDate),
      end: getStatsDayId(endDate),
      days: dayIds.length,
    },
    rowsReturned,
    rawFallbackDayIds,
    missingDayIds,
    isReliable,
  })
}

export async function fetchDailyStatsRange(
  startDate: Date,
  endDate: Date,
  options: { allowRawFallback?: boolean } = {}
): Promise<{
  stats: DailyStatsDoc[]
  missingDayIds: string[]
  unreliableDayIds: string[]
  rawFallbackDayIds: string[]
  meta: StatsMeta | null
}> {
  const dayIds = getDateRangeDayIds(startDate, endDate)
  if (dayIds.length === 0) {
    return {
      stats: [],
      missingDayIds: [],
      unreliableDayIds: [],
      rawFallbackDayIds: [],
      meta: await fetchStatsMeta(),
    }
  }

  const [snapshot, meta] = await Promise.all([
    getDocs(
      query(
        collection(db, DAILY_STATS_COLLECTION),
        where(documentId(), ">=", dayIds[0]),
        where(documentId(), "<=", dayIds[dayIds.length - 1])
      )
    ),
    fetchStatsMeta(),
  ])

  const statsByDay = new Map<string, DailyStatsDoc>()
  snapshot.docs.forEach((docSnapshot) => {
    const data = docSnapshot.data() as DailyStatsDoc
    statsByDay.set(docSnapshot.id, {
      ...emptyDailyStats(docSnapshot.id),
      ...data,
      id: docSnapshot.id,
      dayId: data.dayId || docSnapshot.id,
      schemaVersion: data.schemaVersion || DAILY_STATS_SCHEMA_VERSION,
    })
  })

  const missingDayIds = dayIds.filter((dayId) => !statsByDay.has(dayId))
  const rawFallbackDayIds = Array.from(new Set(missingDayIds)).sort()

  const allowRawFallback = options.allowRawFallback ?? true

  if (rawFallbackDayIds.length > 0 && allowRawFallback) {
    const rawStats = await fetchRawDailyStatsForDayIds(rawFallbackDayIds)
    rawStats.forEach((stat, dayId) => {
      statsByDay.set(dayId, stat)
    })
  }

  const stats = dayIds.map((dayId) => statsByDay.get(dayId) || emptyDailyStats(dayId))

  return {
    stats,
    missingDayIds,
    unreliableDayIds: allowRawFallback ? [] : rawFallbackDayIds,
    rawFallbackDayIds: allowRawFallback ? rawFallbackDayIds : [],
    meta,
  }
}

export async function fetchDailyProductStatsRange(
  startDate: Date,
  endDate: Date,
  options: { allowRawFallback?: boolean } = {}
): Promise<{
  stats: DailyProductStatsDoc[]
  meta: StatsMeta | null
  isReliable: boolean
  rawFallbackDayIds: string[]
}> {
  const dayIds = getDateRangeDayIds(startDate, endDate)
  const allowRawFallback = options.allowRawFallback ?? true
  if (dayIds.length === 0) {
    const meta = await fetchStatsMeta()
    return { stats: [], meta, isReliable: true, rawFallbackDayIds: [] }
  }

  const [snapshot, dailyStatsRange] = await Promise.all([
    getDocs(
      query(
        collection(db, DAILY_PRODUCT_STATS_COLLECTION),
        where("dayId", ">=", dayIds[0]),
        where("dayId", "<=", dayIds[dayIds.length - 1])
      )
    ),
    fetchDailyStatsRange(startDate, endDate, { allowRawFallback }),
  ])

  const productStatsBackedDayIds = new Set(
    snapshot.docs.map((docSnapshot) => (docSnapshot.data() as DailyProductStatsDoc).dayId)
  )
  const {
    stats: dailyStatsForRange,
    missingDayIds: missingDailyStatsDayIds,
    meta,
  } = dailyStatsRange
  const missingProductStatsDayIds = dailyStatsForRange
    .filter((stat) => stat.transactionCount > 0 && !productStatsBackedDayIds.has(stat.dayId))
    .map((stat) => stat.dayId)
  const rawFallbackDayIds = Array.from(
    new Set([...missingDailyStatsDayIds, ...missingProductStatsDayIds])
  ).sort()
  const rawFallbackDaySet = new Set(rawFallbackDayIds)
  const stats: DailyProductStatsDoc[] = snapshot.docs
    .map((docSnapshot) => ({
      ...(docSnapshot.data() as DailyProductStatsDoc),
      id: docSnapshot.id,
    }))
    .filter((stat) => !rawFallbackDaySet.has(stat.dayId))

  if (rawFallbackDayIds.length > 0 && allowRawFallback) {
    const rawProductStats = await fetchRawDailyProductStatsForDayIds(rawFallbackDayIds)
    stats.push(...Array.from(rawProductStats.values()))
  }

  const statsBackedDayIds = dayIds.filter((dayId) => !rawFallbackDaySet.has(dayId))

  const statsAreBacked =
    !!meta?.productBackfillCompleted ||
    statsBackedDayIds.every((dayId) => isAfterBackfill(dayId, meta))
  const isReliable = allowRawFallback
    ? statsAreBacked
    : rawFallbackDayIds.length === 0 && statsAreBacked

  return {
    stats,
    meta,
    isReliable,
    rawFallbackDayIds: allowRawFallback ? rawFallbackDayIds : [],
  }
}

export function getDailyStatsErrorMessage(unreliableDayIds: string[]) {
  if (unreliableDayIds.length === 0) return null

  const firstDay = unreliableDayIds[0]
  const lastDay = unreliableDayIds[unreliableDayIds.length - 1]
  const rangeText = firstDay === lastDay ? firstDay : `${firstDay} - ${lastDay}`

  return `Bu dönem için daily stats eksik (${rangeText}). Backfill/repair çalıştırılmadan ham veri okumaya düşülmedi.`
}
