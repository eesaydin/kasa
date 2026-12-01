/**
 * Daily stats backfill script.
 *
 * Usage:
 *   npx tsx scripts/backfill-daily-stats.ts --start=2026-01-01 --end=2026-06-28
 *   npx tsx scripts/backfill-daily-stats.ts --start=2026-01-01 --end=2026-06-28 --write
 *   npx tsx scripts/backfill-daily-stats.ts --write --mark-complete
 *
 * Notes:
 * - Default mode is dry-run.
 * - Reading historical Firestore documents still consumes reads on Spark.
 * - Use date chunks if the historical dataset is close to or above the daily quota.
 */

import { applicationDefault, cert, getApps, initializeApp } from "firebase-admin/app"
import { FieldValue, Timestamp, getFirestore } from "firebase-admin/firestore"
import { existsSync, readFileSync } from "fs"
import path from "path"
import {
  DAILY_PRODUCT_STATS_COLLECTION,
  DAILY_STATS_COLLECTION,
  DAILY_STATS_META_ID,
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
  emptyDailyProductStatsNumbers,
  emptyDailyStats,
  getDateRangeDayIds,
  getStatsDayId,
  parseDayId,
  type DailyProductStatsDoc,
  type DailyProductStatsNumbers,
  type DailyStatsDoc,
  type DailyStatsNumbers,
  type SaleStatsLike,
} from "../lib/stats/daily-stats-core"

function loadEnvFile() {
  const envPath = path.join(process.cwd(), ".env.local")
  if (!existsSync(envPath)) return

  const envContent = readFileSync(envPath, "utf-8")
  envContent.split("\n").forEach((line) => {
    const trimmedLine = line.trim()
    if (!trimmedLine || trimmedLine.startsWith("#")) return
    const [key, ...valueParts] = trimmedLine.split("=")
    const value = valueParts.join("=").trim()
    if (key && value && process.env[key] === undefined) {
      process.env[key.trim()] = value
    }
  })
}

function normalizePrivateKey(value?: string) {
  return value?.replace(/\\n/g, "\n")
}

function getCredential() {
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON
  if (serviceAccountJson) {
    const parsed = JSON.parse(serviceAccountJson)
    return cert({
      projectId: parsed.project_id || parsed.projectId,
      clientEmail: parsed.client_email || parsed.clientEmail,
      privateKey: normalizePrivateKey(parsed.private_key || parsed.privateKey),
    })
  }

  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL
  const privateKey = normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY)
  if (projectId && clientEmail && privateKey) {
    return cert({ projectId, clientEmail, privateKey })
  }

  return applicationDefault()
}

function getArg(name: string) {
  const prefix = `--${name}=`
  return process.argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length)
}

function hasFlag(name: string) {
  return process.argv.includes(`--${name}`)
}

function endOfDay(date: Date) {
  const end = new Date(date)
  end.setHours(23, 59, 59, 999)
  return end
}

function addToDailyMap(map: Map<string, DailyStatsDoc>, dayId: string, delta: DailyStatsNumbers) {
  const current = map.get(dayId) || emptyDailyStats(dayId)
  addDailyDelta(current, delta)
  map.set(dayId, current)
}

function addToProductMap(
  map: Map<string, DailyProductStatsDoc>,
  dayId: string,
  productId: string,
  productName: string,
  delta: DailyProductStatsNumbers
) {
  const key = `${dayId}_${productId}`
  const current = map.get(key) || {
    id: key,
    dayId,
    productId,
    productName,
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

async function getCollectionDocs(
  db: FirebaseFirestore.Firestore,
  collectionName: string,
  timestampField: string,
  startDate: Date | null,
  endDate: Date | null
) {
  let ref: FirebaseFirestore.Query = db.collection(collectionName)

  if (startDate) {
    ref = ref.where(timestampField, ">=", Timestamp.fromDate(startDate))
  }
  if (endDate) {
    ref = ref.where(timestampField, "<=", Timestamp.fromDate(endOfDay(endDate)))
  }

  const snapshot = await ref.get()
  return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
}

function mergeRecordsById(...groups: any[][]) {
  const records = new Map<string, any>()

  groups.flat().forEach((record) => {
    records.set(record.id, record)
  })

  return Array.from(records.values())
}

async function getCollectionDocsByDateFields(
  db: FirebaseFirestore.Firestore,
  collectionName: string,
  timestampFields: string[],
  startDate: Date | null,
  endDate: Date | null
) {
  const groups = await Promise.all(
    timestampFields.map((timestampField) =>
      getCollectionDocs(db, collectionName, timestampField, startDate, endDate)
    )
  )

  return mergeRecordsById(...groups)
}

async function getRefundsForSaleIds(db: FirebaseFirestore.Firestore, saleIds: string[]) {
  const refunds: any[] = []

  for (let index = 0; index < saleIds.length; index += 10) {
    const chunk = saleIds.slice(index, index + 10)
    if (chunk.length === 0) continue

    const snapshot = await db.collection("refunds").where("saleId", "in", chunk).get()
    snapshot.docs.forEach((doc) => refunds.push({ id: doc.id, ...doc.data() }))

    const originalSaleSnapshot = await db.collection("refunds").where("originalSaleId", "in", chunk).get()
    originalSaleSnapshot.docs.forEach((doc) => refunds.push({ id: doc.id, ...doc.data() }))
  }

  return mergeRecordsById(refunds)
}

async function commitBatchedWrites(
  db: FirebaseFirestore.Firestore,
  writes: Array<{ collectionName: string; id: string; data: Record<string, unknown> }>
) {
  let batch = db.batch()
  let count = 0

  for (const write of writes) {
    batch.set(db.collection(write.collectionName).doc(write.id), write.data, { merge: false })
    count++

    if (count >= 450) {
      await batch.commit()
      batch = db.batch()
      count = 0
    }
  }

  if (count > 0) {
    await batch.commit()
  }
}

async function main() {
  loadEnvFile()

  if (getApps().length === 0) {
    initializeApp({ credential: getCredential() })
  }

  const db = getFirestore()
  const startArg = getArg("start")
  const endArg = getArg("end")
  const shouldWrite = hasFlag("write")
  const markComplete = hasFlag("mark-complete")
  const startDate = startArg ? parseDayId(startArg) : null
  const endDate = endArg ? parseDayId(endArg) : null

  console.log("Daily stats backfill")
  console.log(`Mode: ${shouldWrite ? "WRITE" : "DRY RUN"}`)
  console.log(`Range: ${startArg || "beginning"} -> ${endArg || "end"}`)
  console.log("")

  const [
    sales,
    expenses,
    refundsByRefundDate,
    customerPayments,
    supplierPayments,
    manualDebtEntries,
  ] = await Promise.all([
    getCollectionDocsByDateFields(db, "sales", ["timestamp", "createdAt"], startDate, endDate),
    getCollectionDocs(db, "expenses", "timestamp", startDate, endDate),
    getCollectionDocsByDateFields(db, "refunds", ["refundedAt", "timestamp"], startDate, endDate),
    getCollectionDocs(db, "customer_payments", "timestamp", startDate, endDate),
    getCollectionDocs(db, "supplier_payments", "timestamp", startDate, endDate),
    getCollectionDocs(db, "manual_debt_entries", "timestamp", startDate, endDate),
  ])

  const dailyStats = new Map<string, DailyStatsDoc>()
  const productStats = new Map<string, DailyProductStatsDoc>()
  const salesById = new Map<string, SaleStatsLike>()

  sales.forEach((sale: any) => {
    salesById.set(sale.id, sale)
    if (sale.isDeleted === true) return

    const dayId = getStatsDayId(sale.timestamp || sale.createdAt)
    addToDailyMap(dailyStats, dayId, calculateSaleDailyDelta(sale))
    calculateProductSaleDeltas(sale).forEach((delta, productId) => {
      addToProductMap(productStats, dayId, productId, delta.productName, delta)
    })
  })

  expenses.forEach((expense: any) => {
    if (expense.isDeleted === true) return
    addToDailyMap(dailyStats, getStatsDayId(expense.timestamp), calculateExpenseDailyDelta(expense))
  })

  refundsByRefundDate.forEach((refund: any) => {
    if (refund.isDeleted === true) return
    addToDailyMap(dailyStats, getStatsDayId(refund.refundedAt || refund.timestamp), calculateRefundDailyDelta(refund))
  })

  customerPayments.forEach((payment: any) => {
    if (payment.isDeleted === true) return
    addToDailyMap(dailyStats, getStatsDayId(payment.timestamp), calculateCustomerPaymentDailyDelta(payment))
  })

  supplierPayments.forEach((payment: any) => {
    if (payment.isDeleted === true) return
    addToDailyMap(dailyStats, getStatsDayId(payment.timestamp), calculateSupplierPaymentDailyDelta(payment))
  })

  manualDebtEntries.forEach((entry: any) => {
    if (entry.isDeleted === true) return
    addToDailyMap(dailyStats, getStatsDayId(entry.timestamp), calculateManualDebtDailyDelta(entry))
  })

  const saleIds = Array.from(salesById.keys())
  const refundsForSelectedSales = await getRefundsForSaleIds(db, saleIds)
  refundsForSelectedSales.forEach((refund: any) => {
    if (refund.isDeleted === true) return

    const sale = salesById.get(refund.saleId) || salesById.get(refund.originalSaleId)
    if (!sale || sale.isDeleted === true) return

    const saleDayId = getStatsDayId(sale.timestamp || sale.createdAt)
    calculateProductRefundDeltas(refund).forEach((delta, productId) => {
      addToProductMap(productStats, saleDayId, productId, delta.productName, delta)
    })
  })

  const allKnownDayIds = [
    ...Array.from(dailyStats.keys()),
    ...Array.from(productStats.values()).map((stat) => stat.dayId),
  ].sort()

  const firstDay = startArg || allKnownDayIds[0]
  const lastDay = endArg || allKnownDayIds[allKnownDayIds.length - 1]

  if (firstDay && lastDay) {
    getDateRangeDayIds(parseDayId(firstDay), parseDayId(lastDay)).forEach((dayId) => {
      if (!dailyStats.has(dayId)) {
        dailyStats.set(dayId, emptyDailyStats(dayId))
      }
    })
  }

  const dailyWrites = Array.from(dailyStats.entries()).map(([id, data]) => ({
    collectionName: DAILY_STATS_COLLECTION,
    id,
    data: {
      ...data,
      schemaVersion: DAILY_STATS_SCHEMA_VERSION,
      generatedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    },
  }))

  const productWrites = Array.from(productStats.entries()).map(([id, data]) => ({
    collectionName: DAILY_PRODUCT_STATS_COLLECTION,
    id,
    data: {
      ...data,
      schemaVersion: DAILY_STATS_SCHEMA_VERSION,
      generatedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    },
  }))

  const readCountEstimate =
    sales.length +
    expenses.length +
    refundsByRefundDate.length +
    customerPayments.length +
    supplierPayments.length +
    manualDebtEntries.length +
    refundsForSelectedSales.length

  console.log(`Read estimate: ${readCountEstimate}`)
  console.log(`Sales: ${sales.length}`)
  console.log(`Expenses: ${expenses.length}`)
  console.log(`Refunds by date: ${refundsByRefundDate.length}`)
  console.log(`Refunds for selected sales: ${refundsForSelectedSales.length}`)
  console.log(`Customer payments: ${customerPayments.length}`)
  console.log(`Supplier payments: ${supplierPayments.length}`)
  console.log(`Manual debt entries: ${manualDebtEntries.length}`)
  console.log(`Daily stats writes: ${dailyWrites.length}`)
  console.log(`Product stats writes: ${productWrites.length}`)

  if (!shouldWrite) {
    console.log("")
    console.log("Dry run complete. Re-run with --write to apply.")
    return
  }

  await commitBatchedWrites(db, [...dailyWrites, ...productWrites])

  if ((markComplete || (!startArg && !endArg)) && firstDay && lastDay) {
    await db.collection(STATS_META_COLLECTION).doc(DAILY_STATS_META_ID).set({
      schemaVersion: DAILY_STATS_SCHEMA_VERSION,
      backfillCompleted: true,
      productBackfillCompleted: true,
      earliestDate: firstDay,
      latestBackfilledDate: lastDay,
      generatedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      sourceCollections: [
        "sales",
        "expenses",
        "refunds",
        "customer_payments",
        "supplier_payments",
        "manual_debt_entries",
      ],
    }, { merge: true })
  }

  console.log("")
  console.log("Backfill complete.")
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
