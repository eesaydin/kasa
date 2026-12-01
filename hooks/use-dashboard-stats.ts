"use client"

import { useEffect, useMemo, useState } from "react"
import { endOfDay, format, startOfDay, startOfMonth, subDays, subMonths } from "date-fns"
import {
  fetchDailyStatsRange,
  getDailyStatsErrorMessage,
  logStatsSourceUsage,
} from "@/lib/firebase/daily-stats"
import {
  getSalesTotal,
  type DailyStatsDoc,
} from "@/lib/stats/daily-stats-core"

type DashboardChartPoint = {
  date: string
  day: string
  sales: number
  storeSales: number
  onlineSales: number
  transactions: number
  storeTransactions: number
  onlineTransactions: number
  profit: number
  revenue: number
  expenses: number
  averageBasket: number
  storeAverageBasket: number
  onlineAverageBasket: number
  cost: number
  storeCost: number
  onlineCost: number
}

type DashboardStatsData = {
  sales: {
    cash: number
    card: number
    credit: number
    internet: number
    trendyol: number
    getir: number
    yemeksepeti: number
    total: number
  }
  totalSalesRevenue: number
  totalRevenue: number
  transactionCount: number
  averageBasket: number
  totalCost: number
  totalExpenses: number
  totalOtherIncome: number
  totalRefunds: number
  totalRefundCost: number
  grossProfit: number
  netProfit: number
  profitMargin: number
  chartData: DashboardChartPoint[]
}

const dayNames = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"]

function createEmptyStats(startDate: Date, endDate: Date): DashboardStatsData {
  const chartData: DashboardChartPoint[] = []
  const cursor = startOfDay(startDate)
  const finalDay = startOfDay(endDate)

  while (cursor <= finalDay) {
    chartData.push({
      date: format(cursor, "yyyy-MM-dd"),
      day: dayNames[cursor.getDay()],
      sales: 0,
      storeSales: 0,
      onlineSales: 0,
      transactions: 0,
      storeTransactions: 0,
      onlineTransactions: 0,
      profit: 0,
      revenue: 0,
      expenses: 0,
      averageBasket: 0,
      storeAverageBasket: 0,
      onlineAverageBasket: 0,
      cost: 0,
      storeCost: 0,
      onlineCost: 0,
    })
    cursor.setDate(cursor.getDate() + 1)
  }

  return {
    sales: {
      cash: 0,
      card: 0,
      credit: 0,
      internet: 0,
      trendyol: 0,
      getir: 0,
      yemeksepeti: 0,
      total: 0,
    },
    totalSalesRevenue: 0,
    totalRevenue: 0,
    transactionCount: 0,
    averageBasket: 0,
    totalCost: 0,
    totalExpenses: 0,
    totalOtherIncome: 0,
    totalRefunds: 0,
    totalRefundCost: 0,
    grossProfit: 0,
    netProfit: 0,
    profitMargin: 0,
    chartData,
  }
}

function buildStatsFromDailyStats(
  sourceStats: DailyStatsDoc[],
  startDate: Date,
  endDate: Date
): DashboardStatsData {
  const stats = createEmptyStats(startDate, endDate)
  const chartByDate = new Map(stats.chartData.map((point) => [point.date, point]))
  const dailyStats = sourceStats.filter((stat) => {
    const statDate = new Date(`${stat.dayId}T00:00:00`)
    return statDate >= startOfDay(startDate) && statDate <= startOfDay(endDate)
  })

  dailyStats.forEach((dayStats) => {
    const salesTotal = getSalesTotal(dayStats)
    const point = chartByDate.get(dayStats.dayId)

    stats.sales.cash += dayStats.salesCash
    stats.sales.card += dayStats.salesCard
    stats.sales.credit += dayStats.salesCredit
    stats.sales.internet += dayStats.salesInternet
    stats.sales.trendyol += dayStats.salesTrendyol
    stats.sales.getir += dayStats.salesGetir
    stats.sales.yemeksepeti += dayStats.salesYemeksepeti
    stats.transactionCount += dayStats.transactionCount
    stats.totalCost += dayStats.totalCost
    stats.totalExpenses += dayStats.totalExpenses
    stats.totalOtherIncome += dayStats.totalOtherIncome
    stats.totalRefunds += dayStats.totalRefunds
    stats.totalRefundCost += dayStats.totalRefundCost

    if (point) {
      point.sales += salesTotal
      point.storeSales += dayStats.salesCash + dayStats.salesCard + dayStats.salesCredit
      point.onlineSales += dayStats.salesInternet
      point.transactions += dayStats.transactionCount
      point.storeTransactions += dayStats.storeTransactionCount
      point.onlineTransactions += dayStats.onlineTransactionCount
      point.revenue += salesTotal + dayStats.totalOtherIncome
      point.expenses += dayStats.totalCost + dayStats.totalExpenses + dayStats.totalRefunds - dayStats.totalRefundCost
      point.cost += dayStats.totalCost
      point.storeCost += dayStats.storeCost
      point.onlineCost += dayStats.onlineCost
      point.profit += salesTotal + dayStats.totalOtherIncome - dayStats.totalCost - dayStats.totalExpenses - dayStats.totalRefunds + dayStats.totalRefundCost
      point.averageBasket = point.transactions > 0 ? point.sales / point.transactions : 0
      point.storeAverageBasket = point.storeTransactions > 0 ? point.storeSales / point.storeTransactions : 0
      point.onlineAverageBasket = point.onlineTransactions > 0 ? point.onlineSales / point.onlineTransactions : 0
    }
  })

  stats.sales.total =
    stats.sales.cash +
    stats.sales.card +
    stats.sales.credit +
    stats.sales.internet
  stats.totalSalesRevenue = stats.sales.total
  stats.totalRevenue = stats.totalSalesRevenue + stats.totalOtherIncome
  stats.averageBasket = stats.transactionCount > 0 ? stats.sales.total / stats.transactionCount : 0
  stats.grossProfit = stats.totalRevenue - stats.totalCost
  stats.netProfit = stats.grossProfit - stats.totalExpenses - stats.totalRefunds + stats.totalRefundCost
  stats.profitMargin = stats.totalRevenue > 0 ? (stats.netProfit / stats.totalRevenue) * 100 : 0

  return stats
}

export function useDashboardStats() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [sourceStats, setSourceStats] = useState<DailyStatsDoc[]>([])

  const dates = useMemo(() => {
    const now = new Date()
    const todayStart = startOfDay(now)
    const todayEnd = endOfDay(now)
    const monthStart = startOfMonth(now)
    const monthEnd = todayEnd
    const chartStart = subDays(todayStart, 29)
    const threeMonthsStart = subMonths(startOfMonth(now), 2)

    return {
      todayStart,
      todayEnd,
      monthStart,
      monthEnd,
      chartStart,
      threeMonthsStart,
      threeMonthsEnd: todayEnd,
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    async function fetchDashboardData() {
      setLoading(true)
      setError(null)

      try {
        const { stats, unreliableDayIds, missingDayIds, rawFallbackDayIds } = await fetchDailyStatsRange(dates.threeMonthsStart, dates.threeMonthsEnd)
        logStatsSourceUsage({
          surface: "Dashboard",
          collectionName: "daily_stats",
          startDate: dates.threeMonthsStart,
          endDate: dates.threeMonthsEnd,
          rawFallbackDayIds,
          missingDayIds,
          rowsReturned: stats.length,
          isReliable: unreliableDayIds.length === 0,
        })
        const statsError = getDailyStatsErrorMessage(unreliableDayIds)
        if (statsError) {
          throw new Error(statsError)
        }

        if (cancelled) return

        setSourceStats(stats)
      } catch (err) {
        if (!cancelled) {
          console.error("Error fetching dashboard stats:", err)
          setError(err as Error)
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    fetchDashboardData()

    return () => {
      cancelled = true
    }
  }, [dates])

  const todayStats = useMemo(
    () => buildStatsFromDailyStats(sourceStats, dates.todayStart, dates.todayEnd),
    [sourceStats, dates]
  )

  const monthlyStats = useMemo(
    () => buildStatsFromDailyStats(sourceStats, dates.monthStart, dates.monthEnd),
    [sourceStats, dates]
  )

  const last30DaysSales = useMemo(
    () => buildStatsFromDailyStats(sourceStats, dates.chartStart, dates.threeMonthsEnd).chartData,
    [sourceStats, dates]
  )

  const last3MonthsSales = useMemo(
    () => buildStatsFromDailyStats(sourceStats, dates.threeMonthsStart, dates.threeMonthsEnd).chartData,
    [sourceStats, dates]
  )

  return {
    todayStats,
    monthlyStats,
    last30DaysSales,
    last3MonthsSales,
    loading,
    error,
  }
}
