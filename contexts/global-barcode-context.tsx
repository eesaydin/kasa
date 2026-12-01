"use client"

import React, { createContext, useContext, useEffect, useRef } from "react"
import { useRouter, usePathname } from "next/navigation"
import { useAuth } from "./auth-context"
import { useToast } from "@/hooks/use-toast"

interface GlobalBarcodeContextType {
  enabled: boolean
}

const GlobalBarcodeContext = createContext<GlobalBarcodeContextType | undefined>(undefined)

export function GlobalBarcodeProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const { user } = useAuth()
  const { toast } = useToast()

  const barcodeBuffer = useRef<string>("")
  const timeoutRef = useRef<NodeJS.Timeout | null>(null)
  const lastKeyTime = useRef<number>(0)

  useEffect(() => {
    // Only activate if user is logged in
    if (!user) return

    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't activate on login page
      if (pathname === "/login") return

      // If already on POS page, let the POS page handle it
      if (pathname === "/pos") return

      const currentTime = Date.now()
      const timeSinceLastKey = currentTime - lastKeyTime.current

      // Check if user is typing in an input/textarea
      const activeElement = document.activeElement
      const isTypingInInput =
        activeElement?.tagName === "INPUT" ||
        activeElement?.tagName === "TEXTAREA" ||
        activeElement?.getAttribute("contenteditable") === "true"

      // If Enter key is pressed
      if (e.key === "Enter") {
        // Don't process if typing in input (let normal behavior happen)
        if (isTypingInInput) return

        if (barcodeBuffer.current.length > 0) {
          const scannedBarcode = barcodeBuffer.current.trim()

          // Clear buffer
          barcodeBuffer.current = ""

          // Clear any pending timeout
          if (timeoutRef.current) {
            clearTimeout(timeoutRef.current)
            timeoutRef.current = null
          }

          // Only process if barcode is not empty and has reasonable length
          if (scannedBarcode.length >= 3) {
            // Prevent default behavior
            e.preventDefault()
            e.stopPropagation()

            // Open POS page in a new tab with the barcode as a query parameter
            window.open(`/pos?barcode=${encodeURIComponent(scannedBarcode)}`, "_blank")
            
            // Show toast notification
            toast({
              title: "Barkod okundu",
              description: "POS sayfası yeni sekmede açılıyor...",
              duration: 2000,
            })
          }
        }
        return
      }

      // Don't accumulate characters if user is typing in an input field
      if (isTypingInInput) return

      // Barcode scanners typically input characters very quickly (< 100ms between characters)
      // If more than 100ms has passed, this is likely human typing, reset buffer
      if (timeSinceLastKey > 100 && barcodeBuffer.current.length > 0) {
        barcodeBuffer.current = ""
      }

      // Only accumulate printable characters
      if (e.key.length === 1) {
        barcodeBuffer.current += e.key
        lastKeyTime.current = currentTime

        // Clear buffer after 200ms if no Enter key is pressed
        if (timeoutRef.current) {
          clearTimeout(timeoutRef.current)
        }

        timeoutRef.current = setTimeout(() => {
          barcodeBuffer.current = ""
          timeoutRef.current = null
        }, 200)
      }
    }

    // Add event listener with capture phase to catch events early
    window.addEventListener("keydown", handleKeyDown, true)

    // Cleanup
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true)
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current)
      }
    }
  }, [user, pathname, router, toast])

  return (
    <GlobalBarcodeContext.Provider value={{ enabled: !!user }}>
      {children}
    </GlobalBarcodeContext.Provider>
  )
}

export function useGlobalBarcode() {
  const context = useContext(GlobalBarcodeContext)
  if (context === undefined) {
    throw new Error("useGlobalBarcode must be used within a GlobalBarcodeProvider")
  }
  return context
}
