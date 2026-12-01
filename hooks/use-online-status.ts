"use client"

import { useState, useEffect } from "react"

/**
 * Hook to detect online/offline status
 * Uses navigator.onLine and window online/offline events
 */
export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof window !== "undefined" ? navigator.onLine : true
  )

  useEffect(() => {
    // Don't run on server side
    if (typeof window === "undefined") return

    const handleOnline = () => {
      setIsOnline(true)
    }

    const handleOffline = () => {
      setIsOnline(false)
    }

    // Add event listeners
    window.addEventListener("online", handleOnline)
    window.addEventListener("offline", handleOffline)

    // Cleanup
    return () => {
      window.removeEventListener("online", handleOnline)
      window.removeEventListener("offline", handleOffline)
    }
  }, [])

  return { isOnline, isOffline: !isOnline }
}
