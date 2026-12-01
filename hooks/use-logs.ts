"use client"

import { useState, useEffect } from "react"
import {
  collection,
  query,
  orderBy,
  limit,
  where,
  getDocs,
  onSnapshot,
  Timestamp,
  QueryConstraint
} from "firebase/firestore"
import { db } from "@/lib/firebase/config"
import type { Log, LogType } from "@/types"

/**
 * Hook to fetch and subscribe to logs
 * Provides real-time updates and filtering capabilities
 */
export function useLogs(options?: {
  logType?: LogType | "all"
  userId?: string
  startDate?: Date
  endDate?: Date
  limitCount?: number
  realtime?: boolean
  refreshKey?: number
}) {
  const [logs, setLogs] = useState<Log[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const {
    logType = "all",
    userId,
    startDate,
    endDate,
    limitCount = 100,
    realtime = true,
    refreshKey = 0
  } = options || {}

  useEffect(() => {
    setLoading(true)
    setError(null)

    try {
      const constraints: QueryConstraint[] = []

      // Filter by log type
      if (logType !== "all") {
        constraints.push(where("type", "==", logType))
      }

      // Filter by user ID
      if (userId) {
        constraints.push(where("userId", "==", userId))
      }

      // Filter by date range
      if (startDate) {
        constraints.push(where("timestamp", ">=", Timestamp.fromDate(startDate)))
      }
      if (endDate) {
        const endOfDay = new Date(endDate)
        endOfDay.setHours(23, 59, 59, 999)
        constraints.push(where("timestamp", "<=", Timestamp.fromDate(endOfDay)))
      }

      // Order by timestamp (newest first)
      constraints.push(orderBy("timestamp", "desc"))

      // Limit results
      constraints.push(limit(limitCount))

      const q = query(collection(db, "logs"), ...constraints)

      if (realtime) {
        // Subscribe to real-time updates
        const unsubscribe = onSnapshot(
          q,
          (snapshot) => {
            const logsData = snapshot.docs.map((doc) => ({
              id: doc.id,
              ...doc.data(),
            })) as Log[]
            setLogs(logsData)
            setLoading(false)
          },
          (err) => {
            console.error("Error fetching logs:", err)
            setError("Loglar yüklenirken bir hata oluştu")
            setLoading(false)
          }
        )

        return () => unsubscribe()
      } else {
        // One-time fetch
        getDocs(q)
          .then((snapshot) => {
            const logsData = snapshot.docs.map((doc) => ({
              id: doc.id,
              ...doc.data(),
            })) as Log[]
            setLogs(logsData)
            setLoading(false)
          })
          .catch((err) => {
            console.error("Error fetching logs:", err)
            setError("Loglar yüklenirken bir hata oluştu")
            setLoading(false)
          })
      }
    } catch (err) {
      console.error("Error setting up logs query:", err)
      setError("Log sorgusu oluşturulurken bir hata oluştu")
      setLoading(false)
    }
  }, [logType, userId, startDate, endDate, limitCount, realtime, refreshKey])

  return { logs, loading, error }
}
