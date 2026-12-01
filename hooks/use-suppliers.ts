import { useState, useEffect, useCallback } from "react"
import { Supplier, SupplierPayment, ManualDebtType } from "@/types"
import {
  addSupplier as addSupplierFn,
  updateSupplier as updateSupplierFn,
  getSupplierPayments as getSupplierPaymentsFn,
  addSupplierPaymentWithPocket as addSupplierPaymentWithPocketFn,
  updateSupplierPayment as updateSupplierPaymentFn,
  updateManualDebtEntry as updateManualDebtEntryFn,
  subscribeToSuppliers,
} from "@/lib/firebase/suppliers"
import { useAuth } from "@/contexts/auth-context"

/**
 * Tedarikçi listesini real-time dinleyen hook
 */
export function useSuppliers() {
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setLoading(true)
    setError(null)

    // Real-time listener
    const unsubscribe = subscribeToSuppliers((suppliersData) => {
      setSuppliers(suppliersData)
      setLoading(false)
    })

    // Cleanup
    return () => unsubscribe()
  }, [])

  return { suppliers, loading, error }
}

/**
 * Tedarikçi işlemlerini yöneten hook (ekleme, güncelleme, ödeme)
 */
export function useSupplierActions() {
  const { user } = useAuth()
  const [isProcessing, setIsProcessing] = useState(false)

  /**
   * Yeni tedarikçi ekler
   */
  const addSupplier = useCallback(async (
    name: string,
    phone: string,
    email: string | null,
    address: string | null
  ): Promise<void> => {
    if (!user) {
      throw new Error("Kullanıcı oturumu bulunamadı")
    }

    if (!name || !phone) {
      throw new Error("Tedarikçi adı ve telefon zorunludur")
    }

    setIsProcessing(true)
    try {
      await addSupplierFn(name, phone, email, address)
    } catch (error: any) {
      console.error("Tedarikçi ekleme hatası:", error)
      throw error
    } finally {
      setIsProcessing(false)
    }
  }, [user])

  /**
   * Tedarikçi bilgilerini günceller
   */
  const updateSupplier = useCallback(async (
    supplierId: string,
    updates: {
      name?: string
      phone?: string
      email?: string | null
      address?: string | null
    }
  ): Promise<void> => {
    if (!user) {
      throw new Error("Kullanıcı oturumu bulunamadı")
    }

    setIsProcessing(true)
    try {
      await updateSupplierFn(supplierId, updates)
    } catch (error: any) {
      console.error("Tedarikçi güncelleme hatası:", error)
      throw error
    } finally {
      setIsProcessing(false)
    }
  }, [user])

  /**
   * Tedarikçiye ödeme yapar
   */
  const makePayment = useCallback(async (
    supplierId: string,
    amount: number,
    paymentMethod: "eft" | "cash" | "check",
    description?: string,
    pocketAmount: number = 0
  ): Promise<void> => {
    if (!user) {
      throw new Error("Kullanıcı oturumu bulunamadı")
    }

    if (amount < 0 || pocketAmount < 0) {
      throw new Error("Ödeme tutarları negatif olamaz")
    }

    if (amount === 0 && pocketAmount === 0) {
      throw new Error("En az bir ödeme tutarı girilmelidir")
    }

    setIsProcessing(true)
    try {
      await addSupplierPaymentWithPocketFn(
        supplierId,
        amount,
        pocketAmount,
        paymentMethod,
        user.uid,
        description
      )
    } catch (error: any) {
      console.error("Ödeme hatası:", error)
      throw error
    } finally {
      setIsProcessing(false)
    }
  }, [user])

  /**
   * Tedarikçi ödemesini günceller (fark hesaplamasıyla)
   */
  const updatePayment = useCallback(async (
    paymentId: string,
    supplierId: string,
    oldAmount: number,
    newAmount: number,
    newPaymentMethod?: "eft" | "cash" | "check",
    newDescription?: string
  ): Promise<void> => {
    if (!user) {
      throw new Error("Kullanıcı oturumu bulunamadı")
    }

    setIsProcessing(true)
    try {
      await updateSupplierPaymentFn(
        paymentId,
        supplierId,
        oldAmount,
        newAmount,
        newPaymentMethod,
        newDescription
      )
    } catch (error: any) {
      console.error("Ödeme güncelleme hatası:", error)
      throw error
    } finally {
      setIsProcessing(false)
    }
  }, [user])

  /**
   * Manuel borç girişini günceller (fark hesaplamasıyla)
   */
  const updateManualEntry = useCallback(async (
    entryId: string,
    supplierId: string,
    oldAmount: number,
    oldType: ManualDebtType,
    newAmount: number,
    newType: ManualDebtType,
    newReason?: string
  ): Promise<void> => {
    if (!user) {
      throw new Error("Kullanıcı oturumu bulunamadı")
    }

    setIsProcessing(true)
    try {
      await updateManualDebtEntryFn(
        entryId,
        supplierId,
        oldAmount,
        oldType,
        newAmount,
        newType,
        newReason
      )
    } catch (error: any) {
      console.error("Manuel borç güncelleme hatası:", error)
      throw error
    } finally {
      setIsProcessing(false)
    }
  }, [user])

  return {
    addSupplier,
    updateSupplier,
    makePayment,
    updatePayment,
    updateManualEntry,
    isProcessing,
  }
}

/**
 * Tedarikçi ödeme geçmişini getiren hook
 */
export function useSupplierPayments(supplierId: string | null) {
  const [payments, setPayments] = useState<SupplierPayment[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetchPayments = useCallback(async () => {
    if (!supplierId) {
      setLoading(false)
      return
    }

    try {
      setLoading(true)
      setError(null)
      const paymentsData = await getSupplierPaymentsFn(supplierId)
      setPayments(paymentsData)
    } catch (err: any) {
      setError(err.message || "Ödeme geçmişi yüklenirken hata oluştu")
      console.error(err)
    } finally {
      setLoading(false)
    }
  }, [supplierId])

  useEffect(() => {
    fetchPayments()
  }, [fetchPayments])

  const refresh = useCallback(() => {
    fetchPayments()
  }, [fetchPayments])

  return { payments, loading, error, refresh }
}
