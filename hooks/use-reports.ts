"use client"

import { useState, useEffect } from "react"
import { collection, query, where, getDocs, Timestamp } from "firebase/firestore"
import { db } from "@/lib/firebase/config"
import { getEndOfDay } from "@/lib/utils/date-helpers"
import { fetchDailyProductStatsRange, logStatsSourceUsage } from "@/lib/firebase/daily-stats"
import type {
  Product,
  Customer,
  Supplier,
  ProductSalesReport,
  SupplierPayment,
} from "@/types"
/**
 * Hook for Best Sellers Report
 * Returns products sorted by revenue and quantity sold
 */
export function useBestSellersReport(startDate: Date, endDate: Date) {
  const [loading, setLoading] = useState(false)
  const [data, setData] = useState<ProductSalesReport[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const fetchReport = async () => {
      setLoading(true)
      setError(null)

      try {
        const { stats, isReliable, rawFallbackDayIds } = await fetchDailyProductStatsRange(startDate, endDate)
        logStatsSourceUsage({
          surface: "Best Sellers Report",
          collectionName: "daily_product_stats",
          startDate,
          endDate,
          rawFallbackDayIds,
          rowsReturned: stats.length,
          isReliable,
        })
        if (!isReliable) {
          throw new Error("Bu dönem için daily product stats eksik. Backfill/repair çalıştırılmadan ham veri okumaya düşülmedi.")
        }

        const productMap = new Map<string, ProductSalesReport>()
        stats.forEach((stat) => {
          const existing = productMap.get(stat.productId)

          if (existing) {
            existing.quantitySold += stat.quantitySold || 0
            existing.totalRevenue += stat.totalRevenue || 0
            existing.totalCost += stat.totalCost || 0
            existing.totalProfit += stat.totalProfit || 0
            existing.totalDiscount += stat.totalDiscount || 0
          } else {
            productMap.set(stat.productId, {
              productId: stat.productId,
              productName: stat.productName || "Bilinmeyen Ürün",
              quantitySold: stat.quantitySold || 0,
              totalRevenue: stat.totalRevenue || 0,
              totalCost: stat.totalCost || 0,
              totalProfit: stat.totalProfit || 0,
              totalDiscount: stat.totalDiscount || 0,
            })
          }
        })

        // Convert to array and sort by revenue (then by quantity)
        const sortedData = Array.from(productMap.values())
          .filter((item) =>
            Math.abs(item.quantitySold) > 0.000001 ||
            Math.abs(item.totalRevenue) > 0.000001 ||
            Math.abs(item.totalCost) > 0.000001 ||
            Math.abs(item.totalProfit) > 0.000001 ||
            Math.abs(item.totalDiscount) > 0.000001
          )
          .sort((a, b) => {
            if (b.totalRevenue !== a.totalRevenue) {
              return b.totalRevenue - a.totalRevenue
            }
            return b.quantitySold - a.quantitySold
          })

        setData(sortedData)
      } catch (err) {
        console.error("Error fetching best sellers report:", err)
        setError("Rapor yüklenirken bir hata oluştu")
      } finally {
        setLoading(false)
      }
    }

    fetchReport()
  }, [startDate, endDate])

  return { data, loading, error }
}

/**
 * Hook for Customer Balance Report
 * Returns customers with outstanding balances
 */
export function useCustomerBalanceReport() {
  const [loading, setLoading] = useState(false)
  const [data, setData] = useState<Customer[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const fetchReport = async () => {
      setLoading(true)
      setError(null)

      try {
        // Fetch all customers with balance > 0
        const customersQuery = query(
          collection(db, "customers"),
          where("totalBalance", ">", 0)
        )
        const snapshot = await getDocs(customersQuery)
        const customers = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as Customer[]

        // Sort by balance descending
        const sortedData = customers.sort((a, b) => b.totalBalance - a.totalBalance)

        setData(sortedData)
      } catch (err) {
        console.error("Error fetching customer balance report:", err)
        setError("Rapor yüklenirken bir hata oluştu")
      } finally {
        setLoading(false)
      }
    }

    fetchReport()
  }, [])

  return { data, loading, error }
}

/**
 * Hook for Supplier Balance Report
 * Returns suppliers with outstanding balances
 */
export function useSupplierBalanceReport() {
  const [loading, setLoading] = useState(false)
  const [data, setData] = useState<Supplier[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const fetchReport = async () => {
      setLoading(true)
      setError(null)

      try {
        // Fetch all suppliers with balance > 0
        const suppliersQuery = query(
          collection(db, "suppliers"),
          where("totalBalance", ">", 0)
        )
        const snapshot = await getDocs(suppliersQuery)
        const suppliers = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as Supplier[]

        // Sort by balance descending
        const sortedData = suppliers.sort((a, b) => b.totalBalance - a.totalBalance)

        setData(sortedData)
      } catch (err) {
        console.error("Error fetching supplier balance report:", err)
        setError("Rapor yüklenirken bir hata oluştu")
      } finally {
        setLoading(false)
      }
    }

    fetchReport()
  }, [])

  return { data, loading, error }
}

/**
 * Hook for Supplier Payments Report
 * Returns payments made to suppliers within date range
 */
export function useSupplierPaymentsReport(startDate: Date, endDate: Date) {
  const [loading, setLoading] = useState(false)
  const [data, setData] = useState<Array<SupplierPayment & { supplierName: string }>>([])
  const [totalPayments, setTotalPayments] = useState(0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const fetchReport = async () => {
      setLoading(true)
      setError(null)

      try {
        const startTimestamp = Timestamp.fromDate(startDate)
        const endTimestamp = Timestamp.fromDate(getEndOfDay(endDate)) // End of the day

        // Fetch all suppliers to map names
        const suppliersSnapshot = await getDocs(collection(db, "suppliers"))
        const supplierMap = new Map<string, string>()
        suppliersSnapshot.docs.forEach(doc => {
          const data = doc.data()
          supplierMap.set(doc.id, data.name || "Bilinmeyen Tedarikçi")
        })

        // Fetch payments within date range
        const paymentsQuery = query(
          collection(db, "supplier_payments"),
          where("timestamp", ">=", startTimestamp),
          where("timestamp", "<=", endTimestamp)
        )
        const paymentsSnapshot = await getDocs(paymentsQuery)

        // Fetch manual debt entries (type check adjustment/payment)
        // Some payments might be recorded as manual debt entries (pocket payments)
        // We want to include them if they represent payments (decrease)
        const manualDebtQuery = query(
          collection(db, "manual_debt_entries"),
          where("timestamp", ">=", startTimestamp),
          where("timestamp", "<=", endTimestamp),
          where("type", "==", "decrease") // Only decreases (payments)
        )
        const manualDebtSnapshot = await getDocs(manualDebtQuery)

        const payments: Array<SupplierPayment & { supplierName: string }> = []

        // Process official payments
        paymentsSnapshot.docs.forEach(doc => {
          const data = doc.data()
          // Only include if not soft deleted (if applicable, though payments don't have isDeleted usually)
          if (data.isDeleted) return

          payments.push({
            id: doc.id,
            supplierId: data.supplierId,
            supplierName: supplierMap.get(data.supplierId) || "Silinmiş Tedarikçi",
            amount: data.amount,
            paymentMethod: data.paymentMethod,
            description: data.description,
            timestamp: (data.timestamp as Timestamp).toDate(),
            userId: data.userId
          })
        })

        // Process manual debt entries (as payments)
        manualDebtSnapshot.docs.forEach(doc => {
          const data = doc.data()
          payments.push({
            id: doc.id,
            supplierId: data.supplierId,
            supplierName: supplierMap.get(data.supplierId) || "Silinmiş Tedarikçi",
            amount: data.amount,
            paymentMethod: "cash", // Assume cash/pocket for manual entries or display as custom
            description: `(Manuel) ${data.reason}`,
            timestamp: (data.timestamp as Timestamp).toDate(),
            userId: data.userId
          })
        })

        // Sort by date desc
        payments.sort((a, b) => {
          const dateA = a.timestamp instanceof Timestamp ? a.timestamp.toDate() : a.timestamp as Date
          const dateB = b.timestamp instanceof Timestamp ? b.timestamp.toDate() : b.timestamp as Date
          return dateB.getTime() - dateA.getTime()
        })

        const total = payments.reduce((sum, p) => sum + p.amount, 0)

        setData(payments)
        setTotalPayments(total)
      } catch (err) {
        console.error("Error fetching supplier payments report:", err)
        setError("Rapor yüklenirken bir hata oluştu")
      } finally {
        setLoading(false)
      }
    }

    fetchReport()
  }, [startDate, endDate])

  return { data, totalPayments, loading, error }
}

/**
 * Hook for Stock Value Report
 * Calculates total inventory value (stock * averageCost)
 */
export function useStockValueReport() {
  const [loading, setLoading] = useState(false)
  const [data, setData] = useState<Array<Product & { totalValue: number; retailValue: number }>>([])
  const [totalValue, setTotalValue] = useState(0)
  const [totalRetailValue, setTotalRetailValue] = useState(0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const fetchReport = async () => {
      setLoading(true)
      setError(null)

      try {
        // Fetch all non-archived products
        const productsQuery = query(
          collection(db, "products"),
          where("isArchived", "==", false)
        )
        const snapshot = await getDocs(productsQuery)
        const products = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as Product[]

        // Calculate value for each product
        const productsWithValue = products
          .map(product => ({
            ...product,
            totalValue: product.stock * product.averageCost,
            retailValue: product.stock * product.salePrice
          }))
          .filter(p => p.stock > 0) // Only show products with stock
          .sort((a, b) => b.totalValue - a.totalValue)

        const total = productsWithValue.reduce((sum, p) => sum + p.totalValue, 0)
        const totalRetail = productsWithValue.reduce((sum, p) => sum + p.retailValue, 0)

        setData(productsWithValue)
        setTotalValue(total)
        setTotalRetailValue(totalRetail)
      } catch (err) {
        console.error("Error fetching stock value report:", err)
        setError("Rapor yüklenirken bir hata oluştu")
      } finally {
        setLoading(false)
      }
    }

    fetchReport()
  }, [])

  return { data, totalValue, totalRetailValue, loading, error }
}
