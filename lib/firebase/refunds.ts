import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  writeBatch,
  Timestamp,
  increment,
  orderBy,
  limit,
  serverTimestamp,
} from "firebase/firestore"
import { db } from "./config"
import { addRefundStatsToWriter } from "@/lib/firebase/daily-stats"
import { buildProductReorderUpdate } from "@/lib/firebase/reorder-stats"

export interface RefundItem {
  productId: string
  productName: string
  quantity: number
  unitPrice: number
  unitCost?: number // Added for profit calculation
  total: number
}

export interface Refund {
  id: string
  saleId: string
  items: RefundItem[]
  totalAmount: number
  refundedBy: string
  refundedAt: Date
  reason?: string
  originalSale: {
    customerId?: string
    customerName?: string
    paymentType: "cash" | "card" | "credit"
  }
}

export interface SaleForRefund {
  id: string
  items: Array<{
    productId: string
    productName: string
    quantity: number
    unitPrice: number
    unitCost: number
    subtotal: number
  }>
  totalAmount: number
  paymentType: "cash" | "card" | "credit"
  customerId?: string
  customerName?: string
  paidAmount?: number
  createdAt: Date
  refunded?: boolean
  discount?: number
  channel?: string
  channelNote?: string
  onlineOrderNumber?: string
  commissionRate?: number | null
}

/**
 * Satış ID'sine göre satış kaydını getir
 * NOT: Soft-deleted satışlar null olarak döner
 */
export async function getSaleById(saleId: string): Promise<SaleForRefund | null> {
  try {
    const saleDoc = await getDoc(doc(db, "sales", saleId))
    if (!saleDoc.exists()) {
      return null
    }

    const data = saleDoc.data()

    // Filter out soft-deleted sales
    if (data.isDeleted === true) {
      return null
    }

    return {
      id: saleDoc.id,
      items: data.items || [],
      totalAmount: data.totalAmount || 0,
      paymentType: data.paymentType || "cash",
      customerId: data.customerId,
      customerName: data.customerName,
      createdAt: data.timestamp?.toDate() || data.createdAt?.toDate() || new Date(),
      refunded: data.refunded || false,
      discount: data.discount || 0,
      channel: data.channel || undefined,
      channelNote: data.channelNote || undefined,
      onlineOrderNumber: data.onlineOrderNumber || undefined,
      commissionRate: data.commissionRate ?? null,
    }
  } catch (error) {
    console.error("Error fetching sale:", error)
    throw new Error("Satış kaydı getirilemedi")
  }
}

/**
 * Son satışları getir (iade yapılabilecek satışlar)
 * Soft-deleted ve refunded satışları filtreler
 */
export async function getRecentSales(limitCount = 50): Promise<SaleForRefund[]> {
  try {
    // Composite index hatası yerine, tüm satışları çek ve filtrele
    const salesQuery = query(
      collection(db, "sales"),
      orderBy("createdAt", "desc"),
      limit(limitCount * 3) // İade edilmiş + soft-deleted filtreleyeceğimiz için daha fazla çek
    )

    const snapshot = await getDocs(salesQuery)

    // İade edilmemiş VE soft-delete edilmemiş satışları filtrele
    const sales = snapshot.docs
      .map((doc) => {
        const data = doc.data()
        return {
          id: doc.id,
          items: data.items || [],
          totalAmount: data.totalAmount || 0,
          paymentType: data.paymentType || "cash",
          customerId: data.customerId,
          customerName: data.customerName,
          createdAt: data.timestamp?.toDate() || data.createdAt?.toDate() || new Date(),
          refunded: data.refunded || false,
          isDeleted: data.isDeleted || false,
          discount: data.discount || 0,
        }
      })
      .filter((sale) => !sale.refunded && !sale.isDeleted) // İade edilmemiş VE soft-delete edilmemiş olanları al
      .slice(0, limitCount) // İstenen sayıya düşür

    return sales
  } catch (error) {
    console.error("Error fetching recent sales:", error)
    throw new Error("Son satışlar getirilemedi")
  }
}

/**
 * Satış iadesi oluştur
 * - Satışı "refunded" olarak işaretle
 * - Ürün stoklarını geri ekle
 * - Müşteri bakiyesini düzelt (kredili satışlarda)
 * - Kasa kaydını düzelt (nakit/kart ödemelerinde)
 * - İade kaydı oluştur
 */
export async function createRefund(
  saleId: string,
  selectedItems: RefundItem[],
  userId: string,
  reason?: string
): Promise<string> {
  const batch = writeBatch(db)

  try {
    // Satış kaydını getir
    const sale = await getSaleById(saleId)
    if (!sale) {
      throw new Error("Satış bulunamadı")
    }

    if (sale.refunded) {
      throw new Error("Bu satış zaten iade edilmiş")
    }

    // İade tutarını hesapla
    const totalRefundAmount = selectedItems.reduce((sum, item) => sum + item.total, 0)

    // Ürünlerin varlığını kontrol et
    const productChecks = await Promise.all(
      selectedItems.map(async (item) => {
        const productDoc = await getDoc(doc(db, "products", item.productId))
        if (!productDoc.exists()) {
          console.warn(`Ürün bulunamadı: ${item.productId} - ${item.productName}`)
        }
        return {
          exists: productDoc.exists(),
          productId: item.productId,
          productName: item.productName,
          stock: Number(productDoc.data()?.stock || 0),
          reorderStats: productDoc.data()?.reorderStats,
        }
      })
    )

    const missingProducts = productChecks.filter((p) => !p.exists)
    if (missingProducts.length > 0) {
      console.warn("Bazı ürünler bulunamadı:", missingProducts)
      // Devam et ama uyarı ver
    }

    // Müşteri varlığını kontrol et (kredili satışlarda)
    if (sale.paymentType === "credit" && sale.customerId) {
      const customerDoc = await getDoc(doc(db, "customers", sale.customerId))
      if (!customerDoc.exists()) {
        throw new Error("Müşteri kaydı bulunamadı. İade yapılamıyor.")
      }
    }

    // İade kaydı oluştur
    const refundRef = doc(collection(db, "refunds"))
    const refundDate = new Date()
    const refundTimestamp = Timestamp.fromDate(refundDate)
    const refundData: any = {
      saleId,
      items: selectedItems,
      productIds: selectedItems.map((item) => item.productId),
      totalAmount: totalRefundAmount,
      refundedBy: userId,
      refundedAt: refundTimestamp,
      originalSale: {
        customerId: sale.customerId || null,
        customerName: sale.customerName || null,
        paymentType: sale.paymentType,
      },
    }

    // Only add reason if it exists
    if (reason) {
      refundData.reason = reason
    }

    batch.set(refundRef, refundData)
    addRefundStatsToWriter(batch, refundData, {
      refundDate,
      originalSaleDate: sale.createdAt,
    })

    // Satış kaydını güncelle (refunded = true)
    const saleRef = doc(db, "sales", saleId)
    batch.update(saleRef, {
      refunded: true,
      refundedAt: refundTimestamp,
      refundedBy: userId,
      refundedItems: selectedItems.map((item) => ({ productId: item.productId, quantity: item.quantity })),
      refundedAmount: totalRefundAmount,
    })

    // Ürün stoklarını geri ekle (sadece mevcut ürünler için)
    for (const item of selectedItems) {
      const productExists = productChecks.find((p) => p.productId === item.productId)?.exists
      if (productExists) {
        const productRef = doc(db, "products", item.productId)
        const productCheck = productChecks.find((p) => p.productId === item.productId)
        const originalQuantity = sale.items.find((saleItem) => saleItem.productId === item.productId)?.quantity || 0
        batch.update(productRef, {
          stock: increment(item.quantity), // Stoku geri ekle
          updatedAt: serverTimestamp(),
          ...buildProductReorderUpdate({
            date: sale.createdAt,
            quantityDelta: -item.quantity,
            transactionDelta: item.quantity >= originalQuantity ? -1 : 0,
            currentStock: productCheck?.stock,
            stockDelta: item.quantity,
            existingStats: productCheck?.reorderStats,
          }),
        })
      }
    }

    // Müşteri bakiyesini düzelt (kredili satışlarda)
    if (sale.paymentType === "credit" && sale.customerId) {
      const customerRef = doc(db, "customers", sale.customerId)
      batch.update(customerRef, {
        totalBalance: increment(-totalRefundAmount), // Borcu azalt
      })
    }

    // Batch'i çalıştır
    await batch.commit()

    return refundRef.id
  } catch (error) {
    console.error("Error creating refund:", error)
    if (error instanceof Error) {
      throw error
    }
    throw new Error("İade işlemi başarısız")
  }
}

/**
 * İade kayıtlarını getir
 */
export async function getRefunds(limitCount = 100): Promise<Refund[]> {
  try {
    const refundsQuery = query(
      collection(db, "refunds"),
      orderBy("refundedAt", "desc"),
      limit(limitCount)
    )

    const snapshot = await getDocs(refundsQuery)
    return snapshot.docs.map((doc) => {
      const data = doc.data()
      return {
        id: doc.id,
        saleId: data.saleId,
        items: data.items || [],
        totalAmount: data.totalAmount || 0,
        refundedBy: data.refundedBy,
        refundedAt: data.refundedAt?.toDate() || new Date(),
        reason: data.reason,
        originalSale: data.originalSale || {},
      } as Refund
    })
  } catch (error) {
    console.error("Error fetching refunds:", error)
    throw new Error("İade kayıtları getirilemedi")
  }
}
