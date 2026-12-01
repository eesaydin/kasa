"use client"

import {
  collection,
  getDocs,
  query,
  Timestamp,
  where,
} from "firebase/firestore"
import { db } from "@/lib/firebase/config"
import {
  DAILY_STATS_SCHEMA_VERSION,
  addDailyDelta,
  calculateCustomerPaymentDailyDelta,
  calculateExpenseDailyDelta,
  calculateManualDebtDailyDelta,
  calculateProductRefundDeltas,
  calculateProductSaleDeltas,
  calculateRefundDailyDelta,
  calculateSaleDailyDelta,
  calculateSupplierPaymentDailyDelta,
  emptyDailyProductStatsNumbers,
  emptyDailyStats,
  getStatsDayId,
  parseDayId,
  type CustomerPaymentStatsLike,
  type DailyProductStatsDoc,
  type DailyProductStatsNumbers,
  type DailyStatsDoc,
  type DailyStatsNumbers,
  type ExpenseStatsLike,
  type RefundStatsLike,
  type SaleStatsLike,
  type SupplierPaymentStatsLike,
  toDate,
} from "@/lib/stats/daily-stats-core"

type RawRecord = Record<string, any> & { id: string }
type ManualDebtStatsInput = Parameters<typeof calculateManualDebtDailyDelta>[0]

function endOfLocalDay(date: Date) {
  const value = new Date(date)
  value.setHours(23, 59, 59, 999)
  return value
}

function nextDayId(dayId: string) {
  const date = parseDayId(dayId)
  date.setDate(date.getDate() + 1)
  return getStatsDayId(date)
}

function groupConsecutiveDayIds(dayIds: string[]) {
  const sortedDayIds = Array.from(new Set(dayIds)).sort()
  const groups: string[][] = []

  sortedDayIds.forEach((dayId) => {
    const currentGroup = groups[groups.length - 1]
    if (!currentGroup || nextDayId(currentGroup[currentGroup.length - 1]) !== dayId) {
      groups.push([dayId])
      return
    }

    currentGroup.push(dayId)
  })

  return groups
}

function getRecordDayId(record: RawRecord, fields: string[]) {
  for (const field of fields) {
    const date = toDate(record[field])
    if (date) return getStatsDayId(date)
  }

  return null
}

function mergeRecordsById(...groups: RawRecord[][]) {
  const records = new Map<string, RawRecord>()

  groups.flat().forEach((record) => {
    records.set(record.id, record)
  })

  return Array.from(records.values())
}

async function getDocsByDateRange(
  collectionName: string,
  timestampField: string,
  startDate: Date,
  endDate: Date
) {
  const snapshot = await getDocs(
    query(
      collection(db, collectionName),
      where(timestampField, ">=", Timestamp.fromDate(startDate)),
      where(timestampField, "<=", Timestamp.fromDate(endDate))
    )
  )

  return snapshot.docs.map((docSnapshot) => ({
    id: docSnapshot.id,
    ...docSnapshot.data(),
  })) as RawRecord[]
}

async function getDocsByDateFields(
  collectionName: string,
  timestampFields: string[],
  startDate: Date,
  endDate: Date
) {
  const groups = await Promise.all(
    timestampFields.map((timestampField) =>
      getDocsByDateRange(collectionName, timestampField, startDate, endDate)
    )
  )

  return mergeRecordsById(...groups)
}

async function getRefundsForSaleIds(saleIds: string[]) {
  const refunds: RawRecord[] = []

  for (let index = 0; index < saleIds.length; index += 10) {
    const chunk = saleIds.slice(index, index + 10)
    if (chunk.length === 0) continue

    const bySaleId = await getDocs(query(collection(db, "refunds"), where("saleId", "in", chunk)))
    bySaleId.docs.forEach((docSnapshot) => {
      refunds.push({ id: docSnapshot.id, ...docSnapshot.data() } as RawRecord)
    })

    const byOriginalSaleId = await getDocs(query(collection(db, "refunds"), where("originalSaleId", "in", chunk)))
    byOriginalSaleId.docs.forEach((docSnapshot) => {
      refunds.push({ id: docSnapshot.id, ...docSnapshot.data() } as RawRecord)
    })
  }

  return mergeRecordsById(refunds)
}

function mergeDaily(map: Map<string, DailyStatsDoc>, dayId: string, delta: DailyStatsNumbers) {
  const current = map.get(dayId) || emptyDailyStats(dayId)
  addDailyDelta(current, delta)
  map.set(dayId, current)
}

function mergeProduct(
  map: Map<string, DailyProductStatsDoc>,
  dayId: string,
  productId: string,
  productName: string,
  delta: DailyProductStatsNumbers
) {
  if (!productId) return

  const key = `${dayId}_${productId}`
  const current = map.get(key) || {
    id: key,
    dayId,
    productId,
    productName: productName || "Bilinmeyen Ürün",
    schemaVersion: DAILY_STATS_SCHEMA_VERSION,
    ...emptyDailyProductStatsNumbers(),
  }

  current.productName = productName || current.productName
  current.quantitySold += delta.quantitySold
  current.totalRevenue += delta.totalRevenue
  current.totalCost += delta.totalCost
  current.totalProfit += delta.totalProfit
  current.totalDiscount += delta.totalDiscount
  map.set(key, current)
}

export async function fetchRawDailyStatsForDayIds(dayIds: string[]) {
  const targetDayIds = Array.from(new Set(dayIds)).sort()
  const targetDaySet = new Set(targetDayIds)
  const stats = new Map(targetDayIds.map((dayId) => [dayId, emptyDailyStats(dayId)]))

  for (const group of groupConsecutiveDayIds(targetDayIds)) {
    const startDate = parseDayId(group[0])
    const endDate = endOfLocalDay(parseDayId(group[group.length - 1]))

    const [
      sales,
      refunds,
      expenses,
      customerPayments,
      supplierPayments,
      manualDebtEntries,
    ] = await Promise.all([
      getDocsByDateFields("sales", ["timestamp", "createdAt"], startDate, endDate),
      getDocsByDateFields("refunds", ["refundedAt", "timestamp"], startDate, endDate),
      getDocsByDateRange("expenses", "timestamp", startDate, endDate),
      getDocsByDateRange("customer_payments", "timestamp", startDate, endDate),
      getDocsByDateRange("supplier_payments", "timestamp", startDate, endDate),
      getDocsByDateRange("manual_debt_entries", "timestamp", startDate, endDate),
    ])

    sales.forEach((sale) => {
      const dayId = getRecordDayId(sale, ["timestamp", "createdAt"])
      if (!dayId || !targetDaySet.has(dayId)) return
      mergeDaily(stats, dayId, calculateSaleDailyDelta(sale as SaleStatsLike))
    })

    refunds.forEach((refund) => {
      const dayId = getRecordDayId(refund, ["refundedAt", "timestamp"])
      if (!dayId || !targetDaySet.has(dayId)) return
      mergeDaily(stats, dayId, calculateRefundDailyDelta(refund as RefundStatsLike))
    })

    expenses.forEach((expense) => {
      const dayId = getRecordDayId(expense, ["timestamp"])
      if (!dayId || !targetDaySet.has(dayId)) return
      mergeDaily(stats, dayId, calculateExpenseDailyDelta(expense as ExpenseStatsLike))
    })

    customerPayments.forEach((payment) => {
      const dayId = getRecordDayId(payment, ["timestamp"])
      if (!dayId || !targetDaySet.has(dayId)) return
      mergeDaily(stats, dayId, calculateCustomerPaymentDailyDelta(payment as CustomerPaymentStatsLike))
    })

    supplierPayments.forEach((payment) => {
      const dayId = getRecordDayId(payment, ["timestamp"])
      if (!dayId || !targetDaySet.has(dayId)) return
      mergeDaily(stats, dayId, calculateSupplierPaymentDailyDelta(payment as SupplierPaymentStatsLike))
    })

    manualDebtEntries.forEach((entry) => {
      const dayId = getRecordDayId(entry, ["timestamp"])
      if (!dayId || !targetDaySet.has(dayId)) return
      mergeDaily(stats, dayId, calculateManualDebtDailyDelta(entry as ManualDebtStatsInput))
    })
  }

  return stats
}

export async function fetchRawDailyProductStatsForDayIds(dayIds: string[]) {
  const targetDayIds = Array.from(new Set(dayIds)).sort()
  const targetDaySet = new Set(targetDayIds)
  const productStats = new Map<string, DailyProductStatsDoc>()

  for (const group of groupConsecutiveDayIds(targetDayIds)) {
    const startDate = parseDayId(group[0])
    const endDate = endOfLocalDay(parseDayId(group[group.length - 1]))
    const sales = await getDocsByDateFields("sales", ["timestamp", "createdAt"], startDate, endDate)
    const salesById = new Map<string, RawRecord>()

    sales.forEach((sale) => {
      salesById.set(sale.id, sale)
      const dayId = getRecordDayId(sale, ["timestamp", "createdAt"])
      if (!dayId || !targetDaySet.has(dayId) || sale.isDeleted === true) return

      calculateProductSaleDeltas(sale as SaleStatsLike).forEach((delta, productId) => {
        mergeProduct(productStats, dayId, productId, delta.productName, delta)
      })
    })

    const refunds = await getRefundsForSaleIds(sales.map((sale) => sale.id).filter(Boolean))
    refunds.forEach((refund) => {
      if (refund.isDeleted === true) return

      const sale = salesById.get(refund.saleId || refund.originalSaleId)
      const saleDayId = sale ? getRecordDayId(sale, ["timestamp", "createdAt"]) : null
      if (!saleDayId || !targetDaySet.has(saleDayId) || sale?.isDeleted === true) return

      calculateProductRefundDeltas(refund as RefundStatsLike).forEach((delta, productId) => {
        mergeProduct(productStats, saleDayId, productId, delta.productName, delta)
      })
    })
  }

  return productStats
}
