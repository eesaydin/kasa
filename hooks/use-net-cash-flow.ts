"use client"

import { useState, useEffect } from "react"
import { startOfDay } from "date-fns"
import {
    fetchDailyStatsRange,
    getDailyStatsErrorMessage,
    logStatsSourceUsage,
} from "@/lib/firebase/daily-stats"
import {
    getCustomerPaymentsTotal,
    getSupplierPaymentsTotal,
    sumDailyStats,
} from "@/lib/stats/daily-stats-core"

export interface NetCashFlowData {
    // Inflows
    inflows: {
        sales: number // Cash + Card + Internet (non-credit)
        customerPayments: number // Debt collections
        otherIncome: number
        total: number
    }

    // Outflows
    outflows: {
        supplierPayments: number
        expenses: number
        refunds: number // Cash refunds only
        total: number
    }

    // Net
    netCashFlow: number

    // Breakdown for detailed view
    details: {
        salesCash: number
        salesCard: number
        salesInternet: number

        collectionCash: number // collections via cash
        collectionCard: number // collections via card
        collectionEft: number // collections via eft

        supplierPaymentCash: number
        supplierPaymentEft: number
        supplierPaymentCheck: number
    }
}

export function useNetCashFlow(startDate: Date, endDate: Date) {
    const [loading, setLoading] = useState(true)
    const [data, setData] = useState<NetCashFlowData | null>(null)

    useEffect(() => {
        const fetchData = async () => {
            setLoading(true)
            try {
                const rangeStart = startOfDay(startDate)
                const { stats, unreliableDayIds, missingDayIds, rawFallbackDayIds } = await fetchDailyStatsRange(rangeStart, endDate)
                logStatsSourceUsage({
                    surface: "Net Cash Flow Report",
                    collectionName: "daily_stats",
                    startDate: rangeStart,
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
                const salesCash = totals.salesCash
                const salesCard = totals.salesCard
                const salesInternet = totals.salesInternet
                const collectionCash = totals.customerPaymentCash
                const collectionCard = totals.customerPaymentCard
                const collectionEft = totals.customerPaymentEft
                const expensesTotal = totals.totalExpenses
                const otherIncomeTotal = totals.totalOtherIncome
                const supplierPaymentCash = totals.supplierPaymentCash + totals.supplierManualDebtPayments
                const supplierPaymentEft = totals.supplierPaymentEft
                const supplierPaymentCheck = totals.supplierPaymentCheck
                const cashRefunds = totals.cashRefunds

                // Aggregate
                const salesTotal = salesCash + salesCard + salesInternet
                const customerPaymentsTotal = getCustomerPaymentsTotal(totals)
                const totalInflows = salesTotal + customerPaymentsTotal + otherIncomeTotal

                const supplierPaymentsTotal = getSupplierPaymentsTotal(totals) + totals.supplierManualDebtPayments
                const totalOutflows = supplierPaymentsTotal + expensesTotal + cashRefunds

                setData({
                    inflows: {
                        sales: salesTotal,
                        customerPayments: customerPaymentsTotal,
                        otherIncome: otherIncomeTotal,
                        total: totalInflows
                    },
                    outflows: {
                        supplierPayments: supplierPaymentsTotal,
                        expenses: expensesTotal,
                        refunds: cashRefunds,
                        total: totalOutflows
                    },
                    netCashFlow: totalInflows - totalOutflows,
                    details: {
                        salesCash,
                        salesCard,
                        salesInternet,
                        collectionCash,
                        collectionCard,
                        collectionEft,
                        supplierPaymentCash,
                        supplierPaymentEft,
                        supplierPaymentCheck
                    }
                })

            } catch (error) {
                console.error("Error fetching net cash flow:", error)
                setData(null)
            } finally {
                setLoading(false)
            }
        }

        fetchData()
    }, [startDate, endDate])

    return { data, loading }
}
