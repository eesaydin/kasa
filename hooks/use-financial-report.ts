"use client"

import { useState, useEffect } from "react"
import { startOfDay } from "date-fns"
import {
  fetchDailyStatsRange,
  getDailyStatsErrorMessage,
  logStatsSourceUsage,
} from "@/lib/firebase/daily-stats"
import {
  calculateAverageDailyProfitability,
  calculateDailyStatsProfitability,
  getSalesTotal,
  sumDailyStats,
  type DailyStatsDoc,
} from "@/lib/stats/daily-stats-core"

export interface FinancialReportData {
  // Sales Performance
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
  totalSalesRevenue?: number
  transactionCount: number
  averageBasket: number
  dailyAverage: number
  averageDailyProfitMargin: number
  averageDailyMarkup: number
  totalDiscount: number

  // Costs & Expenses
  totalCost: number
  totalExpenses: number
  totalOtherIncome: number // Ek gelirler
  totalRefunds: number
  totalRefundCost: number
  cashRefunds: number // Only cash/card refunds (for Net Cash)

  // Cash Flow
  cashFlow: number // Cash + Card + Other Income
  netCash: number // cashFlow - cashRefunds - expenses

  // Profitability
  grossProfit: number
  netProfit: number
  profitMargin: number
  markup: number

  // Weekly Chart Data
  chartData: {
    date: string
    day: string
    sales: number
    transactions: number
    profit: number
    averageBasket: number
    cost: number
  }[]
}

function getDayCount(startDate: Date, endDate: Date): number {
  const start = startOfDay(startDate)
  const end = startOfDay(endDate)
  const diffTime = Math.abs(end.getTime() - start.getTime())
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24))
  return diffDays + 1 // Include both start and end day
}

function buildChartData(stats: DailyStatsDoc[]) {
  const dayNames = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"]

  return stats.map((stat) => {
    const date = new Date(`${stat.dayId}T00:00:00`)
    const sales = getSalesTotal(stat)
    const profit = sales - stat.totalCost - stat.totalRefunds + stat.totalRefundCost

    return {
      date: stat.dayId,
      day: dayNames[date.getDay()],
      sales,
      transactions: stat.transactionCount,
      profit,
      averageBasket: stat.transactionCount > 0 ? sales / stat.transactionCount : 0,
      cost: stat.totalCost,
    }
  })
}

export function useFinancialReport(startDate: Date, endDate: Date) {
  const [loading, setLoading] = useState(true)
  const [data, setData] = useState<FinancialReportData | null>(null)

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true)
      try {
        const { stats, unreliableDayIds, missingDayIds, rawFallbackDayIds } = await fetchDailyStatsRange(startDate, endDate)
        logStatsSourceUsage({
          surface: "Financial Report",
          collectionName: "daily_stats",
          startDate,
          endDate,
          rawFallbackDayIds,
          missingDayIds,
          rowsReturned: stats.length,
          isReliable: unreliableDayIds.length === 0,
        })
        const statsError = getDailyStatsErrorMessage(unreliableDayIds)
        if (statsError) {
          throw new Error(statsError)
        }

        const totals = sumDailyStats(stats)

        // Calculate totals
        const totalSales = getSalesTotal(totals)
        // Other income and expenses are not part of this report's cash flow
        const cashFlow = totals.salesCash + totals.salesCard + totals.salesInternet
        const netCash = cashFlow - totals.cashRefunds

        // Calculate profitability
        const totalRevenue = totalSales
        const grossProfit = totalRevenue - totals.totalCost
        const profitability = calculateDailyStatsProfitability(totals)
        const averageDailyProfitability = calculateAverageDailyProfitability(stats)

        // Calculate averages
        const averageBasket = totals.transactionCount > 0 ? totalRevenue / totals.transactionCount : 0
        const dayCount = getDayCount(startDate, endDate)
        const dailyAverage = dayCount > 0 ? totalRevenue / dayCount : 0

        setData({
          sales: {
            cash: totals.salesCash,
            card: totals.salesCard,
            credit: totals.salesCredit,
            internet: totals.salesInternet,
            trendyol: totals.salesTrendyol,
            getir: totals.salesGetir,
            yemeksepeti: totals.salesYemeksepeti,
            total: totalSales,
          },
          totalSalesRevenue: totalSales,
          transactionCount: totals.transactionCount,
          averageBasket,
          dailyAverage,
          averageDailyProfitMargin: averageDailyProfitability.profitMargin,
          averageDailyMarkup: averageDailyProfitability.markup,
          totalCost: totals.totalCost,
          totalExpenses: totals.totalExpenses,
          totalOtherIncome: totals.totalOtherIncome,
          totalRefunds: totals.totalRefunds,
          totalRefundCost: totals.totalRefundCost,
          cashRefunds: totals.cashRefunds,
          cashFlow,
          netCash,
          grossProfit,
          netProfit: profitability.netProfit,
          profitMargin: profitability.profitMargin,
          markup: profitability.markup,

          totalDiscount: totals.totalDiscount,
          chartData: buildChartData(stats),
        })
      } catch (error) {
        console.error("Error fetching financial report:", error)
        setData(null)
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [startDate, endDate])

  return { data, loading }
}
