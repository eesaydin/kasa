"use client"

import React, { createContext, useContext, useEffect, useState } from "react"
import { endOfDay, startOfDay, subDays } from "date-fns"
import {
  fetchDailyProductStatsRange,
  logStatsSourceUsage,
} from "@/lib/firebase/daily-stats"
import { DAILY_PRODUCT_STATS_COLLECTION } from "@/lib/stats/daily-stats-core"

type ProductSearchRankingContextValue = {
  salesRankByProductId: Map<string, number>
  loading: boolean
  isReliable: boolean
}

const defaultValue: ProductSearchRankingContextValue = {
  salesRankByProductId: new Map(),
  loading: false,
  isReliable: false,
}

const ProductSearchRankingContext = createContext<ProductSearchRankingContextValue>(defaultValue)

export function ProductSearchRankingProvider({ children }: { children: React.ReactNode }) {
  const [salesRankByProductId, setSalesRankByProductId] = useState<Map<string, number>>(new Map())
  const [loading, setLoading] = useState(true)
  const [isReliable, setIsReliable] = useState(false)

  useEffect(() => {
    let cancelled = false

    async function fetchRankingStats() {
      setLoading(true)

      const endDate = endOfDay(new Date())
      const startDate = startOfDay(subDays(endDate, 6))

      try {
        const { stats, isReliable, rawFallbackDayIds } = await fetchDailyProductStatsRange(
          startDate,
          endDate,
          { allowRawFallback: false }
        )

        logStatsSourceUsage({
          surface: "Product Search Ranking",
          collectionName: DAILY_PRODUCT_STATS_COLLECTION,
          startDate,
          endDate,
          rawFallbackDayIds,
          rowsReturned: stats.length,
          isReliable,
        })

        if (cancelled) return

        if (!isReliable) {
          setSalesRankByProductId(new Map())
          setIsReliable(false)
          return
        }

        const nextRank = new Map<string, number>()
        stats.forEach((stat) => {
          const quantitySold = Number(stat.quantitySold || 0)
          if (!Number.isFinite(quantitySold)) return

          nextRank.set(
            stat.productId,
            (nextRank.get(stat.productId) || 0) + quantitySold
          )
        })

        Array.from(nextRank.entries()).forEach(([productId, quantitySold]) => {
          if (quantitySold <= 0) {
            nextRank.delete(productId)
          }
        })

        setSalesRankByProductId(nextRank)
        setIsReliable(true)
      } catch (error) {
        console.error("Error fetching product search ranking stats:", error)
        if (!cancelled) {
          setSalesRankByProductId(new Map())
          setIsReliable(false)
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    fetchRankingStats()

    return () => {
      cancelled = true
    }
  }, [])

  return (
    <ProductSearchRankingContext.Provider value={{ salesRankByProductId, loading, isReliable }}>
      {children}
    </ProductSearchRankingContext.Provider>
  )
}

export function useProductSearchRanking() {
  return useContext(ProductSearchRankingContext)
}
