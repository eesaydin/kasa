import { eachDayOfInterval, format, startOfDay } from "date-fns"

export const DAILY_STATS_COLLECTION = "daily_stats"
export const DAILY_PRODUCT_STATS_COLLECTION = "daily_product_stats"
export const STATS_META_COLLECTION = "stats_meta"
export const DAILY_STATS_META_ID = "daily"
export const DAILY_STATS_SCHEMA_VERSION = 1

export type DailyStatsNumbers = {
  salesCash: number
  salesCard: number
  salesCredit: number
  salesInternet: number
  salesTrendyol: number
  salesGetir: number
  salesYemeksepeti: number
  transactionCount: number
  storeTransactionCount: number
  onlineTransactionCount: number
  totalCost: number
  storeCost: number
  onlineCost: number
  totalDiscount: number
  totalExpenses: number
  totalOtherIncome: number
  totalRefunds: number
  totalRefundCost: number
  cashRefunds: number
  customerPaymentCash: number
  customerPaymentCard: number
  customerPaymentEft: number
  supplierPaymentCash: number
  supplierPaymentEft: number
  supplierPaymentCheck: number
  supplierManualDebtPayments: number
}

export type DailyStatsDoc = DailyStatsNumbers & {
  id?: string
  dayId: string
  schemaVersion: number
}

export type DailyProductStatsNumbers = {
  quantitySold: number
  totalRevenue: number
  totalCost: number
  totalProfit: number
  totalDiscount: number
}

export type DailyProductStatsDoc = DailyProductStatsNumbers & {
  id?: string
  dayId: string
  productId: string
  productName: string
  schemaVersion: number
}

export type StatsMeta = {
  schemaVersion: number
  backfillCompleted?: boolean
  productBackfillCompleted?: boolean
  earliestDate?: string
  latestBackfilledDate?: string
  generatedAt?: unknown
  updatedAt?: unknown
}

type TimestampLike = {
  toDate?: () => Date
  seconds?: number
  _seconds?: number
}

export type SaleStatsLike = {
  id?: string
  items?: Array<{
    productId?: string
    productName?: string
    quantity?: number
    unitPrice?: number
    unitCost?: number
    subtotal?: number
  }>
  totalAmount?: number
  paymentType?: "cash" | "card" | "credit" | string
  channel?: string | null
  discount?: number
  timestamp?: Date | TimestampLike | string | null
  createdAt?: Date | TimestampLike | string | null
  isDeleted?: boolean
}

export type RefundStatsLike = {
  id?: string
  saleId?: string
  items?: Array<{
    productId?: string
    productName?: string
    quantity?: number
    unitPrice?: number
    unitCost?: number
    total?: number
  }>
  totalAmount?: number
  totalRefund?: number
  refundedAt?: Date | TimestampLike | string | null
  originalSale?: {
    paymentType?: "cash" | "card" | "credit" | string
  } | null
  isDeleted?: boolean
}

export type ExpenseStatsLike = {
  amount?: number
  type?: "income" | "expense" | string
  timestamp?: Date | TimestampLike | string | null
  isDeleted?: boolean
}

export type CustomerPaymentStatsLike = {
  amount?: number
  paymentMethod?: "cash" | "card" | "eft" | string
  timestamp?: Date | TimestampLike | string | null
  isDeleted?: boolean
}

export type SupplierPaymentStatsLike = {
  amount?: number
  paymentMethod?: "cash" | "eft" | "check" | string
  timestamp?: Date | TimestampLike | string | null
  isDeleted?: boolean
}

export type ManualDebtStatsLike = {
  amount?: number
  type?: "increase" | "decrease" | string
  timestamp?: Date | TimestampLike | string | null
  isDeleted?: boolean
}

export const DAILY_STATS_NUMBER_FIELDS = [
  "salesCash",
  "salesCard",
  "salesCredit",
  "salesInternet",
  "salesTrendyol",
  "salesGetir",
  "salesYemeksepeti",
  "transactionCount",
  "storeTransactionCount",
  "onlineTransactionCount",
  "totalCost",
  "storeCost",
  "onlineCost",
  "totalDiscount",
  "totalExpenses",
  "totalOtherIncome",
  "totalRefunds",
  "totalRefundCost",
  "cashRefunds",
  "customerPaymentCash",
  "customerPaymentCard",
  "customerPaymentEft",
  "supplierPaymentCash",
  "supplierPaymentEft",
  "supplierPaymentCheck",
  "supplierManualDebtPayments",
] as const

export const DAILY_PRODUCT_STATS_NUMBER_FIELDS = [
  "quantitySold",
  "totalRevenue",
  "totalCost",
  "totalProfit",
  "totalDiscount",
] as const

export function emptyDailyStatsNumbers(): DailyStatsNumbers {
  return {
    salesCash: 0,
    salesCard: 0,
    salesCredit: 0,
    salesInternet: 0,
    salesTrendyol: 0,
    salesGetir: 0,
    salesYemeksepeti: 0,
    transactionCount: 0,
    storeTransactionCount: 0,
    onlineTransactionCount: 0,
    totalCost: 0,
    storeCost: 0,
    onlineCost: 0,
    totalDiscount: 0,
    totalExpenses: 0,
    totalOtherIncome: 0,
    totalRefunds: 0,
    totalRefundCost: 0,
    cashRefunds: 0,
    customerPaymentCash: 0,
    customerPaymentCard: 0,
    customerPaymentEft: 0,
    supplierPaymentCash: 0,
    supplierPaymentEft: 0,
    supplierPaymentCheck: 0,
    supplierManualDebtPayments: 0,
  }
}

export function emptyDailyStats(dayId: string): DailyStatsDoc {
  return {
    dayId,
    schemaVersion: DAILY_STATS_SCHEMA_VERSION,
    ...emptyDailyStatsNumbers(),
  }
}

export function emptyDailyProductStatsNumbers(): DailyProductStatsNumbers {
  return {
    quantitySold: 0,
    totalRevenue: 0,
    totalCost: 0,
    totalProfit: 0,
    totalDiscount: 0,
  }
}

export function toNumber(value: unknown): number {
  const numericValue = Number(value || 0)
  return Number.isFinite(numericValue) ? numericValue : 0
}

export function toDate(value: Date | TimestampLike | string | null | undefined): Date | null {
  if (!value) return null
  if (value instanceof Date) return value
  if (typeof value === "string") {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
  }
  if (typeof value.toDate === "function") return value.toDate()
  if (typeof value.seconds === "number") return new Date(value.seconds * 1000)
  if (typeof value._seconds === "number") return new Date(value._seconds * 1000)
  return null
}

export function getStatsDayId(value: Date | TimestampLike | string | null | undefined = new Date()): string {
  return format(toDate(value) || new Date(), "yyyy-MM-dd")
}

export function parseDayId(dayId: string): Date {
  return startOfDay(new Date(`${dayId}T00:00:00`))
}

export function getDateRangeDayIds(startDate: Date, endDate: Date): string[] {
  const start = startOfDay(startDate)
  const end = startOfDay(endDate)
  if (start > end) return []

  return eachDayOfInterval({ start, end }).map((date) => format(date, "yyyy-MM-dd"))
}

export function sumDailyStats(stats: DailyStatsDoc[]): DailyStatsNumbers {
  const total = emptyDailyStatsNumbers()

  stats.forEach((stat) => {
    DAILY_STATS_NUMBER_FIELDS.forEach((field) => {
      total[field] += toNumber(stat[field])
    })
  })

  return total
}

export function getSalesTotal(stats: DailyStatsNumbers): number {
  return stats.salesCash + stats.salesCard + stats.salesCredit + stats.salesInternet
}

export type DailyStatsProfitabilityMetrics = {
  netProfit: number
  adjustedRevenue: number
  adjustedCost: number
  profitMargin: number
  markup: number
}

export type AverageDailyProfitabilityMetrics = {
  profitMargin: number
  markup: number
  profitMarginDayCount: number
  markupDayCount: number
}

export function calculateDailyStatsProfitability(stats: DailyStatsNumbers): DailyStatsProfitabilityMetrics {
  const sales = getSalesTotal(stats)
  const netProfit = sales - toNumber(stats.totalCost) - toNumber(stats.totalRefunds) + toNumber(stats.totalRefundCost)
  const adjustedRevenue = sales - toNumber(stats.totalRefunds)
  const adjustedCost = toNumber(stats.totalCost) - toNumber(stats.totalRefundCost)

  return {
    netProfit,
    adjustedRevenue,
    adjustedCost,
    profitMargin: adjustedRevenue > 0 ? (netProfit / adjustedRevenue) * 100 : 0,
    markup: adjustedCost > 0 ? (netProfit / adjustedCost) * 100 : 0,
  }
}

export function calculateAverageDailyProfitability(stats: DailyStatsNumbers[]): AverageDailyProfitabilityMetrics {
  let profitMarginTotal = 0
  let profitMarginDayCount = 0
  let markupTotal = 0
  let markupDayCount = 0

  stats.forEach((stat) => {
    const sales = getSalesTotal(stat)
    if (sales <= 0) return

    const profitability = calculateDailyStatsProfitability(stat)

    if (profitability.adjustedRevenue > 0) {
      profitMarginTotal += profitability.profitMargin
      profitMarginDayCount += 1
    }

    if (profitability.adjustedCost > 0) {
      markupTotal += profitability.markup
      markupDayCount += 1
    }
  })

  return {
    profitMargin: profitMarginDayCount > 0 ? profitMarginTotal / profitMarginDayCount : 0,
    markup: markupDayCount > 0 ? markupTotal / markupDayCount : 0,
    profitMarginDayCount,
    markupDayCount,
  }
}

export function getCustomerPaymentsTotal(stats: DailyStatsNumbers): number {
  return stats.customerPaymentCash + stats.customerPaymentCard + stats.customerPaymentEft
}

export function getSupplierPaymentsTotal(stats: DailyStatsNumbers): number {
  return stats.supplierPaymentCash + stats.supplierPaymentEft + stats.supplierPaymentCheck
}

export function addDailyDelta(
  base: DailyStatsNumbers,
  delta: Partial<DailyStatsNumbers>,
  factor = 1
) {
  DAILY_STATS_NUMBER_FIELDS.forEach((field) => {
    base[field] += toNumber(delta[field]) * factor
  })
}

export function calculateSaleDailyDelta(sale: SaleStatsLike, factor = 1): DailyStatsNumbers {
  const delta = emptyDailyStatsNumbers()
  if (sale.isDeleted) return delta

  const amount = toNumber(sale.totalAmount)
  const discount = toNumber(sale.discount)
  const channel = sale.channel || "pos"
  const isOnlineSale = channel !== "pos"
  const paymentType = sale.paymentType || "cash"
  const totalCost = (sale.items || []).reduce(
    (sum, item) => sum + toNumber(item.unitCost) * toNumber(item.quantity),
    0
  )

  delta.transactionCount = 1
  delta.totalCost = totalCost
  delta.totalDiscount = discount

  if (isOnlineSale) {
    delta.onlineTransactionCount = 1
    delta.onlineCost = totalCost
    delta.salesInternet = amount
    if (channel === "trendyol") delta.salesTrendyol = amount
    if (channel === "getir") delta.salesGetir = amount
    if (channel === "yemeksepeti") delta.salesYemeksepeti = amount
  } else if (paymentType === "cash") {
    delta.storeTransactionCount = 1
    delta.storeCost = totalCost
    delta.salesCash = amount
  } else if (paymentType === "card") {
    delta.storeTransactionCount = 1
    delta.storeCost = totalCost
    delta.salesCard = amount
  } else if (paymentType === "credit") {
    delta.storeTransactionCount = 1
    delta.storeCost = totalCost
    delta.salesCredit = amount
  }

  if (factor !== 1) {
    addDailyDelta(delta, { ...delta }, factor - 1)
  }

  return delta
}

export function calculateRefundDailyDelta(refund: RefundStatsLike, factor = 1): DailyStatsNumbers {
  const delta = emptyDailyStatsNumbers()
  if (refund.isDeleted) return delta

  const amount = toNumber(refund.totalAmount ?? refund.totalRefund)
  const paymentType = refund.originalSale?.paymentType
  const refundCost = (refund.items || []).reduce(
    (sum, item) => sum + toNumber(item.unitCost) * toNumber(item.quantity),
    0
  )

  delta.totalRefunds = amount
  delta.totalRefundCost = refundCost
  if (paymentType !== "credit") {
    delta.cashRefunds = amount
  }

  if (factor !== 1) {
    addDailyDelta(delta, { ...delta }, factor - 1)
  }

  return delta
}

export function calculateExpenseDailyDelta(expense: ExpenseStatsLike, factor = 1): DailyStatsNumbers {
  const delta = emptyDailyStatsNumbers()
  if (expense.isDeleted) return delta

  const amount = toNumber(expense.amount)
  if ((expense.type || "expense") === "expense") {
    delta.totalExpenses = amount
  } else if (expense.type === "income") {
    delta.totalOtherIncome = amount
  }

  if (factor !== 1) {
    addDailyDelta(delta, { ...delta }, factor - 1)
  }

  return delta
}

export function calculateCustomerPaymentDailyDelta(
  payment: CustomerPaymentStatsLike,
  factor = 1
): DailyStatsNumbers {
  const delta = emptyDailyStatsNumbers()
  if (payment.isDeleted) return delta

  const amount = toNumber(payment.amount)
  if (payment.paymentMethod === "card") {
    delta.customerPaymentCard = amount
  } else if (payment.paymentMethod === "eft") {
    delta.customerPaymentEft = amount
  } else {
    delta.customerPaymentCash = amount
  }

  if (factor !== 1) {
    addDailyDelta(delta, { ...delta }, factor - 1)
  }

  return delta
}

export function calculateSupplierPaymentDailyDelta(
  payment: SupplierPaymentStatsLike,
  factor = 1
): DailyStatsNumbers {
  const delta = emptyDailyStatsNumbers()
  if (payment.isDeleted) return delta

  const amount = toNumber(payment.amount)
  if (payment.paymentMethod === "cash") {
    delta.supplierPaymentCash = amount
  } else if (payment.paymentMethod === "check") {
    delta.supplierPaymentCheck = amount
  } else {
    delta.supplierPaymentEft = amount
  }

  if (factor !== 1) {
    addDailyDelta(delta, { ...delta }, factor - 1)
  }

  return delta
}

export function calculateManualDebtDailyDelta(entry: ManualDebtStatsLike, factor = 1): DailyStatsNumbers {
  const delta = emptyDailyStatsNumbers()
  if (entry.isDeleted || entry.type !== "decrease") return delta

  delta.supplierManualDebtPayments = toNumber(entry.amount)

  if (factor !== 1) {
    addDailyDelta(delta, { ...delta }, factor - 1)
  }

  return delta
}

export function calculateProductSaleDeltas(
  sale: SaleStatsLike,
  factor = 1
): Map<string, DailyProductStatsNumbers & { productName: string }> {
  const deltas = new Map<string, DailyProductStatsNumbers & { productName: string }>()
  if (sale.isDeleted) return deltas

  const discount = toNumber(sale.discount)
  const totalBeforeDiscount = toNumber(sale.totalAmount) + discount

  ;(sale.items || []).forEach((item) => {
    if (!item.productId) return

    const quantity = toNumber(item.quantity)
    const revenue = toNumber(item.subtotal)
    const cost = toNumber(item.unitCost) * quantity
    const itemDiscount = discount > 0 && totalBeforeDiscount > 0
      ? (revenue / totalBeforeDiscount) * discount
      : 0
    const profit = revenue - itemDiscount - cost
    const current = deltas.get(item.productId) || {
      productName: item.productName || "Bilinmeyen Ürün",
      ...emptyDailyProductStatsNumbers(),
    }

    current.quantitySold += quantity * factor
    current.totalRevenue += revenue * factor
    current.totalCost += cost * factor
    current.totalProfit += profit * factor
    current.totalDiscount += itemDiscount * factor
    deltas.set(item.productId, current)
  })

  return deltas
}

export function calculateProductRefundDeltas(
  refund: RefundStatsLike,
  factor = 1
): Map<string, DailyProductStatsNumbers & { productName: string }> {
  const deltas = new Map<string, DailyProductStatsNumbers & { productName: string }>()
  if (refund.isDeleted) return deltas

  ;(refund.items || []).forEach((item) => {
    if (!item.productId) return

    const quantity = toNumber(item.quantity)
    const grossRefundAmount = item.unitPrice !== undefined
      ? toNumber(item.unitPrice) * quantity
      : toNumber(item.total)
    const netRefundAmount = toNumber(item.total)
    const discountRefunded = grossRefundAmount - netRefundAmount
    const cost = toNumber(item.unitCost) * quantity
    const current = deltas.get(item.productId) || {
      productName: item.productName || "Bilinmeyen Ürün",
      ...emptyDailyProductStatsNumbers(),
    }

    current.quantitySold -= quantity * factor
    current.totalRevenue -= grossRefundAmount * factor
    current.totalCost -= cost * factor
    current.totalProfit -= (netRefundAmount - cost) * factor
    current.totalDiscount -= discountRefunded * factor
    deltas.set(item.productId, current)
  })

  return deltas
}
