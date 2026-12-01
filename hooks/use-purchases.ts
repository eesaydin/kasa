import { useState, useEffect, useCallback } from "react"
import { Purchase } from "@/types"
import {
  createPurchase as createPurchaseFn,
  getPurchases as getPurchasesFn,
  getPurchasesBySupplier as getPurchasesBySupplierFn,
  getPurchasesByProduct as getPurchasesByProductFn,
  updatePurchase as updatePurchaseFn,
  deletePurchase as deletePurchaseFn,
} from "@/lib/firebase/purchases"
import { useAuth } from "@/contexts/auth-context"

/**
 * Satın alma geçmişini getiren hook
 */
export function usePurchases(limit = 100) {
  const [purchases, setPurchases] = useState<Purchase[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    async function fetchPurchases() {
      try {
        setLoading(true)
        setError(null)
        const purchasesData = await getPurchasesFn(limit)
        setPurchases(purchasesData)
      } catch (err: any) {
        setError(err.message || "Satın alma geçmişi yüklenirken hata oluştu")
        console.error(err)
      } finally {
        setLoading(false)
      }
    }

    fetchPurchases()
  }, [limit])

  return { purchases, loading, error }
}

/**
 * Belirli bir tedarikçinin satın alma geçmişini getiren hook
 */
export function useSupplierPurchases(supplierId: string | null, limit = 50) {
  const [purchases, setPurchases] = useState<Purchase[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetchPurchases = useCallback(async () => {
    if (!supplierId) {
      setPurchases([])
      setLoading(false)
      return
    }

    try {
      setLoading(true)
      setError(null)
      const purchasesData = await getPurchasesBySupplierFn(supplierId, limit)
      setPurchases(purchasesData)
    } catch (err: any) {
      setError(err.message || "Satın alma geçmişi yüklenirken hata oluştu")
      console.error(err)
    } finally {
      setLoading(false)
    }
  }, [supplierId, limit])

  useEffect(() => {
    fetchPurchases()
  }, [fetchPurchases])

  return { purchases, loading, error, refresh: fetchPurchases }
}

/**
 * Belirli bir ürünün satın alma geçmişini getiren hook
 */
export function useProductPurchases(productId: string | null, limit = 50) {
  const [purchases, setPurchases] = useState<Purchase[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetchPurchases = useCallback(async () => {
    if (!productId) {
      setPurchases([])
      setLoading(false)
      return
    }

    try {
      setLoading(true)
      setError(null)
      const purchasesData = await getPurchasesByProductFn(productId, limit)
      setPurchases(purchasesData)
    } catch (err: any) {
      setError(err.message || "Satın alma geçmişi yüklenirken hata oluştu")
      console.error(err)
    } finally {
      setLoading(false)
    }
  }, [productId, limit])

  useEffect(() => {
    fetchPurchases()
  }, [fetchPurchases])

  return { purchases, loading, error, refresh: fetchPurchases }
}

/**
 * Satın alma işlemlerini yöneten hook
 */
export function usePurchaseActions() {
  const { user } = useAuth()
  const [isProcessing, setIsProcessing] = useState(false)

  /**
   * Yeni satın alma kaydı oluşturur
   */
  const createPurchase = useCallback(async (
    supplierId: string,
    items: Array<{
      productId: string
      quantity: number
      unitCost: number
      expiryDate: Date | null
    }>
  ): Promise<void> => {
    if (!user) {
      throw new Error("Kullanıcı oturumu bulunamadı")
    }

    if (!supplierId) {
      throw new Error("Tedarikçi seçilmelidir")
    }

    if (items.length === 0) {
      throw new Error("En az bir ürün eklenmelidir")
    }

    // Validasyon: Her item'ı kontrol et
    items.forEach((item, index) => {
      if (!item.productId) {
        throw new Error(`${index + 1}. ürün seçilmedi`)
      }
      if (item.quantity <= 0) {
        throw new Error(`${index + 1}. ürün miktarı 0'dan büyük olmalıdır`)
      }
      if (item.unitCost <= 0) {
        throw new Error(`${index + 1}. ürün maliyeti 0'dan büyük olmalıdır`)
      }
    })

    setIsProcessing(true)
    try {
      await createPurchaseFn(supplierId, items, user.uid)
    } catch (error: any) {
      console.error("Satın alma hatası:", error)
      throw error
    } finally {
      setIsProcessing(false)
    }
  }, [user])

  /**
   * Satın alma kaydını günceller
   */
  const updatePurchase = useCallback(async (
    purchaseId: string,
    updates: {
      supplierId?: string
      items: Array<{
        productId: string
        productName: string
        quantity: number
        unitCost: number
        expiryDate: Date | null
      }>
    }
  ): Promise<void> => {
    if (!user) {
      throw new Error("Kullanıcı oturumu bulunamadı")
    }

    if (!purchaseId) {
      throw new Error("Satın alma ID'si gerekli")
    }

    if (updates.items.length === 0) {
      throw new Error("En az bir ürün olmalıdır")
    }

    // Validasyon: Her item'ı kontrol et
    updates.items.forEach((item, index) => {
      if (!item.productId) {
        throw new Error(`${index + 1}. ürün seçilmedi`)
      }
      if (item.quantity <= 0) {
        throw new Error(`${index + 1}. ürün miktarı 0'dan büyük olmalıdır`)
      }
      if (item.unitCost <= 0) {
        throw new Error(`${index + 1}. ürün maliyeti 0'dan büyük olmalıdır`)
      }
    })

    setIsProcessing(true)
    try {
      await updatePurchaseFn(purchaseId, updates, user.uid)
    } catch (error: any) {
      console.error("Satın alma güncelleme hatası:", error)
      throw error
    } finally {
      setIsProcessing(false)
    }
  }, [user])

  /**
   * Satın alma kaydını siler
   */
  const deletePurchase = useCallback(async (purchaseId: string): Promise<void> => {
    if (!user) {
      throw new Error("Kullanıcı oturumu bulunamadı")
    }

    if (!purchaseId) {
      throw new Error("Satın alma ID'si gerekli")
    }

    setIsProcessing(true)
    try {
      await deletePurchaseFn(purchaseId, user.uid)
    } catch (error: any) {
      console.error("Satın alma silme hatası:", error)
      throw error
    } finally {
      setIsProcessing(false)
    }
  }, [user])

  return {
    createPurchase,
    updatePurchase,
    deletePurchase,
    isProcessing,
  }
}
