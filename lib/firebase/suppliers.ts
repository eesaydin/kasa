import {
  collection,
  addDoc,
  updateDoc,
  doc,
  query,
  orderBy,
  getDocs,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  increment,
  where,
  getDoc,
  writeBatch,
} from "firebase/firestore"
import { db } from "./config"
import { Supplier, SupplierPayment, ManualDebtEntry, ManualDebtType } from "@/types"
import { logSupplierDeletion } from "./logs"
import {
  addManualDebtStatsChangeToWriter,
  addManualDebtStatsToWriter,
  addSupplierPaymentStatsChangeToWriter,
  addSupplierPaymentStatsToWriter,
} from "@/lib/firebase/daily-stats"
import { buildSupplierActivityUpdate } from "@/lib/firebase/reorder-stats"

const SUPPLIERS_COLLECTION = "suppliers"
const SUPPLIER_PAYMENTS_COLLECTION = "supplier_payments"
const MANUAL_DEBT_ENTRIES_COLLECTION = "manual_debt_entries"

/**
 * Yeni tedarikçi ekler
 */
export async function addSupplier(
  name: string,
  phone: string,
  email: string | null,
  address: string | null
): Promise<string> {
  try {
    const supplierData = {
      name,
      phone,
      email,
      address,
      totalBalance: 0, // Başlangıç borcu 0
      createdAt: serverTimestamp(),
    }

    const docRef = await addDoc(collection(db, SUPPLIERS_COLLECTION), supplierData)
    return docRef.id
  } catch (error: any) {
    console.error("Tedarikçi ekleme hatası:", error)
    throw error
  }
}

/**
 * Tedarikçi bilgilerini günceller
 */
export async function updateSupplier(
  supplierId: string,
  updates: {
    name?: string
    phone?: string
    email?: string | null
    address?: string | null
  }
): Promise<void> {
  try {
    await updateDoc(doc(db, SUPPLIERS_COLLECTION, supplierId), updates)
  } catch (error: any) {
    console.error("Tedarikçi güncelleme hatası:", error)
    throw error
  }
}

/**
 * Tedarikçiyi soft delete yapar
 * NOT: Sadece borcu 0 olan tedarikçiler silinebilir
 * Tedarikçi fiziksel olarak silinmez, isDeleted=true olarak işaretlenir
 */
export async function deleteSupplier(
  supplierId: string,
  userId: string,
  deletionReason?: string
): Promise<void> {
  try {
    // Önce tedarikçiyi getir ve borç kontrolü yap
    const supplierRef = doc(db, SUPPLIERS_COLLECTION, supplierId)
    const supplierDoc = await getDoc(supplierRef)

    if (!supplierDoc.exists()) {
      throw new Error("Tedarikçi bulunamadı")
    }

    const supplier = {
      id: supplierDoc.id,
      ...supplierDoc.data(),
    } as Supplier

    if (supplier.isDeleted) {
      throw new Error("Bu tedarikçi zaten silinmiş")
    }

    if (supplier.totalBalance !== 0) {
      throw new Error("Borcu olan tedarikçi silinemez. Önce borç kapatılmalı.")
    }

    // Tedarikçiyi SOFT DELETE olarak işaretle (fiziksel silme YOK)
    await updateDoc(supplierRef, {
      isDeleted: true,
      deletedAt: serverTimestamp(),
      deletedBy: userId,
      deletionReason: deletionReason || null,
    })

    // Audit log oluştur
    await logSupplierDeletion(supplier, userId, deletionReason)
  } catch (error: any) {
    console.error("Tedarikçi silme hatası:", error)
    throw error
  }
}

/**
 * ID'ye göre tedarikçi getirir (soft delete edilenler null döner)
 */
export async function getSupplierById(supplierId: string): Promise<Supplier | null> {
  try {
    const supplierDoc = await getDoc(doc(db, SUPPLIERS_COLLECTION, supplierId))

    if (!supplierDoc.exists()) {
      return null
    }

    const data = supplierDoc.data()

    // Filter out soft-deleted suppliers
    if (data.isDeleted === true) {
      return null
    }

    return {
      id: supplierDoc.id,
      ...data,
      createdAt: (data.createdAt as Timestamp).toDate(),
    } as Supplier
  } catch (error: any) {
    console.error("Tedarikçi detay getirme hatası:", error)
    throw error
  }
}

/**
 * Tedarikçileri real-time dinler (soft delete edilenler hariç)
 * NOTE: Client-side filtering kullanılıyor (index gerektirmez)
 */
export function subscribeToSuppliers(
  callback: (suppliers: Supplier[]) => void
): () => void {
  const q = query(
    collection(db, SUPPLIERS_COLLECTION),
    orderBy("name", "asc")
  )

  return onSnapshot(
    q,
    (snapshot) => {
      // Client-side filtering for soft-deleted suppliers
      const suppliers: Supplier[] = snapshot.docs
        .filter((doc) => doc.data().isDeleted !== true)
        .map((doc) => ({
          id: doc.id,
          ...doc.data(),
          createdAt: (doc.data().createdAt as Timestamp).toDate(),
        })) as Supplier[]

      callback(suppliers)
    },
    (error) => {
      console.error("Tedarikçi dinleme hatası:", error)
      callback([])
    }
  )
}

/**
 * Tedarikçinin ödeme geçmişini getirir
 */
export async function getSupplierPayments(supplierId: string): Promise<SupplierPayment[]> {
  try {
    const q = query(
      collection(db, SUPPLIER_PAYMENTS_COLLECTION),
      where("supplierId", "==", supplierId),
      orderBy("timestamp", "desc")
    )

    const snapshot = await getDocs(q)

    return snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
      timestamp: (doc.data().timestamp as Timestamp).toDate(),
    })) as SupplierPayment[]
  } catch (error: any) {
    console.error("Ödeme geçmişi getirme hatası:", error)
    throw error
  }
}

/**
 * Manuel borç düzeltmesi yapar (artır veya azalt)
 */
export async function addManualDebtEntry(
  supplierId: string,
  amount: number,
  type: ManualDebtType,
  reason: string,
  userId: string
): Promise<void> {
  try {
    if (amount <= 0) {
      throw new Error("Tutar 0'dan büyük olmalıdır")
    }

    if (!reason.trim()) {
      throw new Error("Sebep belirtilmelidir")
    }

    const batch = writeBatch(db)
    const entryRef = doc(collection(db, MANUAL_DEBT_ENTRIES_COLLECTION))
    const statsDate = new Date()
    const entryData = {
      supplierId,
      amount,
      type,
      reason: reason.trim(),
      timestamp: serverTimestamp(),
      userId,
    }

    // Manuel borç kaydı oluştur
    batch.set(entryRef, entryData)
    addManualDebtStatsToWriter(batch, { ...entryData, timestamp: statsDate })

    // Supplier borç bakiyesini güncelle
    const balanceChange = type === "increase" ? amount : -amount
    batch.update(doc(db, SUPPLIERS_COLLECTION, supplierId), {
      totalBalance: increment(balanceChange),
    })

    await batch.commit()
  } catch (error: any) {
    console.error("Manuel borç düzeltme hatası:", error)
    throw error
  }
}

/**
 * Tedarikçinin manuel borç geçmişini getirir
 */
export async function getManualDebtEntries(supplierId: string): Promise<ManualDebtEntry[]> {
  try {
    const q = query(
      collection(db, MANUAL_DEBT_ENTRIES_COLLECTION),
      where("supplierId", "==", supplierId)
    )

    const snapshot = await getDocs(q)

    return snapshot.docs
      .map((doc) => ({
        id: doc.id,
        ...doc.data(),
        timestamp: (doc.data().timestamp as Timestamp).toDate(),
      }))
      .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime()) as ManualDebtEntry[]
  } catch (error: any) {
    console.error("Manuel borç geçmişi getirme hatası:", error)
    throw error
  }
}

/**
 * Tedarikçi ödemesini günceller (fark hesaplamasıyla)
 * Önemli: Eski tutar 10 iken 100 yapılırsa, tedarikçi bakiyesi 90 daha düşer
 */
export async function updateSupplierPayment(
  paymentId: string,
  supplierId: string,
  oldAmount: number,
  newAmount: number,
  newPaymentMethod?: "eft" | "cash" | "check",
  newDescription?: string
): Promise<void> {
  try {
    if (newAmount <= 0) {
      throw new Error("Ödeme tutarı 0'dan büyük olmalıdır")
    }

    const batch = writeBatch(db)

    // Ödeme kaydını güncelle
    const paymentRef = doc(db, SUPPLIER_PAYMENTS_COLLECTION, paymentId)
    const paymentSnap = await getDoc(paymentRef)
    if (!paymentSnap.exists()) {
      throw new Error("Ödeme kaydı bulunamadı")
    }
    const oldPayment = paymentSnap.data()
    const updateData: Record<string, any> = {
      amount: newAmount,
      updatedAt: serverTimestamp(),
    }
    if (newPaymentMethod) {
      updateData.paymentMethod = newPaymentMethod
    }
    if (newDescription !== undefined) {
      updateData.description = newDescription || null
    }
    batch.update(paymentRef, updateData)
    addSupplierPaymentStatsChangeToWriter(batch, oldPayment, {
      ...oldPayment,
      amount: newAmount,
      paymentMethod: newPaymentMethod || oldPayment.paymentMethod,
    })

    // Fark hesapla ve tedarikçi bakiyesini güncelle
    // Eski ödeme borcu azaltmıştı (-oldAmount)
    // Yeni ödeme de borcu azaltacak (-newAmount)
    // Net etki: -newAmount - (-oldAmount) = -newAmount + oldAmount = oldAmount - newAmount
    // Örnek: eski=10, yeni=100 → bakiye farkı = 10 - 100 = -90 (90 daha düşecek)
    const balanceDifference = oldAmount - newAmount
    if (balanceDifference !== 0) {
      const supplierRef = doc(db, SUPPLIERS_COLLECTION, supplierId)
      batch.update(supplierRef, {
        totalBalance: increment(balanceDifference),
        ...buildSupplierActivityUpdate({
          date: oldPayment.timestamp?.toDate?.() || new Date(),
          paymentAmountDelta: newAmount - oldAmount,
        }),
      })
    }

    await batch.commit()
  } catch (error: any) {
    console.error("Tedarikçi ödeme güncelleme hatası:", error)
    throw error
  }
}

/**
 * Manuel borç girişini günceller (fark hesaplamasıyla)
 */
export async function updateManualDebtEntry(
  entryId: string,
  supplierId: string,
  oldAmount: number,
  oldType: ManualDebtType,
  newAmount: number,
  newType: ManualDebtType,
  newReason?: string
): Promise<void> {
  try {
    if (newAmount <= 0) {
      throw new Error("Tutar 0'dan büyük olmalıdır")
    }

    const batch = writeBatch(db)

    // Manuel borç kaydını güncelle
    const entryRef = doc(db, MANUAL_DEBT_ENTRIES_COLLECTION, entryId)
    const entrySnap = await getDoc(entryRef)
    if (!entrySnap.exists()) {
      throw new Error("Manuel borç kaydı bulunamadı")
    }
    const oldEntry = entrySnap.data()
    const updateData: Record<string, any> = {
      amount: newAmount,
      type: newType,
      updatedAt: serverTimestamp(),
    }
    if (newReason !== undefined) {
      updateData.reason = newReason
    }
    batch.update(entryRef, updateData)
    addManualDebtStatsChangeToWriter(batch, oldEntry, {
      ...oldEntry,
      amount: newAmount,
      type: newType,
    })

    // Fark hesapla ve tedarikçi bakiyesini güncelle
    // Eski etki: increase → +oldAmount, decrease → -oldAmount
    // Yeni etki: increase → +newAmount, decrease → -newAmount
    const oldEffect = oldType === "increase" ? oldAmount : -oldAmount
    const newEffect = newType === "increase" ? newAmount : -newAmount
    // Bakiye düzeltmesi: eski etkiyi geri al, yeni etkiyi uygula
    const balanceAdjustment = newEffect - oldEffect

    if (balanceAdjustment !== 0) {
      const supplierRef = doc(db, SUPPLIERS_COLLECTION, supplierId)
      batch.update(supplierRef, {
        totalBalance: increment(balanceAdjustment),
      })
    }

    await batch.commit()
  } catch (error: any) {
    console.error("Manuel borç güncelleme hatası:", error)
    throw error
  }
}

/**
 * Hem resmi hem de cepten ödeme yapar (Atomic Batch)
 */
export async function addSupplierPaymentWithPocket(
  supplierId: string,
  officialAmount: number,
  pocketAmount: number,
  paymentMethod: "eft" | "cash" | "check",
  userId: string,
  description?: string
): Promise<void> {
  try {
    if (officialAmount < 0 || pocketAmount < 0) {
      throw new Error("Ödeme tutarları negatif olamaz")
    }

    if (officialAmount === 0 && pocketAmount === 0) {
      throw new Error("En az bir ödeme tutarı girilmelidir")
    }

    const batch = writeBatch(db)
    const statsDate = new Date()

    // Resmi Ödeme (Varsa)
    if (officialAmount > 0) {
      const paymentRef = doc(collection(db, SUPPLIER_PAYMENTS_COLLECTION))
      const paymentData = {
        supplierId,
        amount: officialAmount,
        paymentMethod,
        description: description || null,
        timestamp: serverTimestamp(),
        userId,
      }
      batch.set(paymentRef, paymentData)
      addSupplierPaymentStatsToWriter(batch, { ...paymentData, timestamp: statsDate })
    }

    // Cepten Ödeme (Varsa) - Manuel Borç Düşüşü olarak kaydedilir
    if (pocketAmount > 0) {
      const pocketRef = doc(collection(db, MANUAL_DEBT_ENTRIES_COLLECTION))
      const pocketData = {
        supplierId,
        amount: pocketAmount,
        type: "decrease",
        reason: `Cepten Ödeme${description ? ` - ${description}` : ""}`,
        timestamp: serverTimestamp(),
        userId,
      }
      batch.set(pocketRef, pocketData)
      addManualDebtStatsToWriter(batch, { ...pocketData, timestamp: statsDate })
    }

    // Tedarikçi Bakiyesini Güncelle
    const totalDeduction = officialAmount + pocketAmount
    const supplierRef = doc(db, SUPPLIERS_COLLECTION, supplierId)
    batch.update(supplierRef, {
      totalBalance: increment(-totalDeduction),
      ...(officialAmount > 0 ? buildSupplierActivityUpdate({
        date: statsDate,
        paymentAmountDelta: officialAmount,
        paymentCountDelta: 1,
      }) : {}),
    })

    await batch.commit()
  } catch (error: any) {
    console.error("Parçalı ödeme hatası:", error)
    throw error
  }
}
