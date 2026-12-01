import { useState, useEffect, useCallback } from "react"
import {
  getSaleById,
  createRefund,
  SaleForRefund,
  RefundItem,
} from "@/lib/firebase/refunds"
import { useAuth } from "@/contexts/auth-context"

/**
 * Hook: Satış ID'sine göre satış getir
 */
export function useSale(saleId: string | null) {
  const [sale, setSale] = useState<SaleForRefund | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!saleId) {
      setSale(null)
      setLoading(false)
      setError(null)
      return
    }

    let isMounted = true

    const fetchSale = async () => {
      try {
        setLoading(true)
        setError(null)
        const data = await getSaleById(saleId)
        if (isMounted) {
          if (!data) {
            setError("Satış bulunamadı")
          }
          setSale(data)
        }
      } catch (err) {
        if (isMounted) {
          setError(err instanceof Error ? err.message : "Satış yüklenemedi")
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    fetchSale()

    return () => {
      isMounted = false
    }
  }, [saleId])

  return { sale, loading, error }
}

/**
 * Hook: İade işlemleri
 */
export function useRefundActions() {
  const { user } = useAuth()
  const [isProcessing, setIsProcessing] = useState(false)

  const processRefund = useCallback(async (
    saleId: string,
    selectedItems: RefundItem[],
    reason?: string
  ): Promise<void> => {
    if (!user) {
      throw new Error("Kullanıcı oturumu bulunamadı")
    }

    if (selectedItems.length === 0) {
      throw new Error("En az bir ürün seçmelisiniz")
    }

    setIsProcessing(true)
    try {
      await createRefund(saleId, selectedItems, user.uid, reason)
    } catch (error) {
      throw error
    } finally {
      setIsProcessing(false)
    }
  }, [user])

  return {
    processRefund,
    isProcessing,
  }
}
