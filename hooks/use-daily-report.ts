"use client"

import { useState, useEffect } from "react"
import { collection, query, where, getDocs, Timestamp, orderBy } from "firebase/firestore"
import { db } from "@/lib/firebase/config"
import { getEndOfDay, getStartOfDay } from "@/lib/utils/date-helpers"
import type { Sale, Log, Expense } from "@/types"
export interface DailyReportData {
    sales: Sale[]
    logs: Log[]
    expenses: Expense[]
    summary: {
        totalRevenue: number
        totalCost: number
        totalProfit: number
        totalDiscount: number
        saleCount: number
        logCount: number
        expenseTotal: number
    }
    productSales: {
        productId: string
        productName: string
        quantity: number
        revenue: number
        cost: number
        profit: number
    }[]
}

export function useDailyReport(date: Date) {
    const [loading, setLoading] = useState(false)
    const [data, setData] = useState<DailyReportData | null>(null)
    const [error, setError] = useState<string | null>(null)

    useEffect(() => {
        const fetchDailyData = async () => {
            setLoading(true)
            setError(null)

            try {
                const startTimestamp = Timestamp.fromDate(getStartOfDay(date))
                const endTimestamp = Timestamp.fromDate(getEndOfDay(date))

                // Fetch Sales
                const salesQuery = query(
                    collection(db, "sales"),
                    where("timestamp", ">=", startTimestamp),
                    where("timestamp", "<=", endTimestamp),
                    orderBy("timestamp", "desc")
                )
                const salesSnapshot = await getDocs(salesQuery)
                const sales = salesSnapshot.docs
                    .map(doc => ({ id: doc.id, ...doc.data() } as Sale))
                    .filter(s => s.isDeleted !== true)

                // Fetch Logs
                const logsQuery = query(
                    collection(db, "logs"),
                    where("timestamp", ">=", startTimestamp),
                    where("timestamp", "<=", endTimestamp),
                    orderBy("timestamp", "desc")
                )
                const logsSnapshot = await getDocs(logsQuery)
                const logs = logsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Log))

                // Fetch Expenses
                const expensesQuery = query(
                    collection(db, "expenses"),
                    where("timestamp", ">=", startTimestamp),
                    where("timestamp", "<=", endTimestamp),
                    orderBy("timestamp", "desc")
                )
                const expensesSnapshot = await getDocs(expensesQuery)
                const expenses = expensesSnapshot.docs
                    .map(doc => ({ id: doc.id, ...doc.data() } as Expense))
                    .filter(e => e.isDeleted !== true)

                // Calculate summary

                // Sales Aggregation
                let totalRevenue = 0
                let totalCost = 0
                let totalDiscount = 0

                // Product Aggregation Map
                const productMap = new Map<string, {
                    productId: string
                    productName: string
                    quantity: number
                    revenue: number
                    cost: number
                    profit: number
                }>()

                sales.forEach(sale => {
                    if (sale.status === "completed" && !sale.refunded) {
                        totalRevenue += sale.totalAmount
                        totalDiscount += (sale.discount || 0)

                        // Calculate total before discount for ratio
                        const saleDiscount = sale.discount || 0
                        const saleTotalAfterDiscount = sale.totalAmount
                        const saleTotalBeforeDiscount = saleTotalAfterDiscount + saleDiscount

                        // Item level calculations
                        sale.items.forEach(item => {
                            const itemRevenueGross = item.subtotal
                            const itemCost = item.unitCost * item.quantity
                            totalCost += itemCost

                            // Calculate pro-rated discount
                            let itemDiscount = 0
                            if (saleDiscount > 0 && saleTotalBeforeDiscount > 0) {
                                const ratio = itemRevenueGross / saleTotalBeforeDiscount
                                itemDiscount = ratio * saleDiscount
                            }

                            const itemRevenueNet = itemRevenueGross - itemDiscount
                            const itemProfit = itemRevenueNet - itemCost

                            // Product aggregation
                            const existing = productMap.get(item.productId)
                            if (existing) {
                                existing.quantity += item.quantity
                                existing.revenue += itemRevenueNet
                                existing.cost += itemCost
                                existing.profit += itemProfit
                            } else {
                                productMap.set(item.productId, {
                                    productId: item.productId,
                                    productName: item.productName,
                                    quantity: item.quantity,
                                    revenue: itemRevenueNet,
                                    cost: itemCost,
                                    profit: itemProfit
                                })
                            }
                        })
                    }
                })

                const totalProfit = totalRevenue - totalCost
                const expenseTotal = expenses.reduce((sum, e) => sum + e.amount, 0)

                // Convert map to array and sort by quantity
                const productSales = Array.from(productMap.values()).sort((a, b) => b.quantity - a.quantity)

                setData({
                    sales,
                    logs,
                    expenses,
                    summary: {
                        totalRevenue,
                        totalCost,
                        totalProfit,
                        totalDiscount,
                        saleCount: sales.filter(s => s.status === "completed" && !s.refunded).length,
                        logCount: logs.length,
                        expenseTotal
                    },
                    productSales
                })

            } catch (err) {
                console.error("Error fetching daily report:", err)
                setError("Günlük rapor verileri alınırken bir hata oluştu.")
            } finally {
                setLoading(false)
            }
        }

        fetchDailyData()
    }, [date])

    return { data, loading, error }
}
