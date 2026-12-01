import {
  collection,
  query,
  where,
  orderBy,
  getDocs,
  writeBatch,
  doc,
  getDoc,
  serverTimestamp,
  Timestamp,
  increment,
  runTransaction,
  Transaction,
  limit as firestoreLimit,
} from "firebase/firestore"
import { db } from "./config"
import { Purchase, PurchaseItem, Product } from "@/types"
import { logPurchaseDeletion, logPurchaseSupplierChange } from "./logs"
import { COLLECTIONS } from "@/lib/constants"
import {
  buildProductReorderUpdate,
  buildSupplierActivityUpdate,
  markSupplierCatalogProductsForRepair,
  setSupplierCatalogPurchase,
} from "@/lib/firebase/reorder-stats"

function purchaseDate(value: Timestamp | Date | undefined): Date {
  if (value instanceof Date) return value
  if (value && typeof value.toDate === "function") return value.toDate()
  return new Date()
}

const PURCHASES_COLLECTION = COLLECTIONS.PURCHASES
const PRODUCTS_COLLECTION = COLLECTIONS.PRODUCTS
const SUPPLIERS_COLLECTION = COLLECTIONS.SUPPLIERS

/**
 * Floating point hatasını minimize etmek için sonuçları 4 haneye yuvarlar
 */
function roundToCents(value: number): number {
  return Math.round(value * 10000) / 10000
}

/**
 * Ağırlıklı ortalama maliyet hesaplama
 * Formula: newAvgCost = ((oldStock * oldAvgCost) + (newQty * newUnitCost)) / (oldStock + newQty)
 */
function calculateWeightedAverage(
  oldStock: number,
  oldAvgCost: number,
  newQty: number,
  newUnitCost: number
): number {
  // İlk alımsa direkt yeni maliyeti kullan
  if (oldStock === 0) {
    return newUnitCost
  }

  const totalOldCost = oldStock * oldAvgCost
  const totalNewCost = newQty * newUnitCost
  const totalStock = oldStock + newQty

  // Eğer toplam stok 0 veya negatifse (örn: eksi stoktan çıkarken),
  // maliyet hesaplanamaz (bölme hatası). Bu durumda en son alış fiyatını kabul et.
  if (totalStock <= 0) {
    return newUnitCost
  }

  return roundToCents((totalOldCost + totalNewCost) / totalStock)
}

/**
 * Yeni satın alma kaydı oluşturur
 * - Ürün stoklarını artırır
 * - Ağırlıklı ortalama maliyetleri günceller
 * - Tedarikçi borç bakiyesini artırır
 * - Tüm işlemler atomic (batch write)
 */
export async function createPurchase(
  supplierId: string,
  items: Array<{
    productId: string
    quantity: number
    unitCost: number
    expiryDate: Date | null
  }>,
  userId: string
): Promise<string> {
  try {
    if (items.length === 0) {
      throw new Error("En az bir ürün eklenmelidir")
    }

    // Batch write başlat (atomic transaction)
    const batch = writeBatch(db)
    const statsDate = new Date()

    // Toplam tutarı hesapla
    const totalAmount = items.reduce((sum, item) => sum + item.quantity * item.unitCost, 0)

    // Purchase kaydını hazırla
    const purchaseRef = doc(collection(db, PURCHASES_COLLECTION))
    const productsById = new Map<string, { ref: ReturnType<typeof doc>; data: Product; name: string }>()
    for (const item of items) {
      const productRef = doc(db, PRODUCTS_COLLECTION, item.productId)
      const productDoc = await getDoc(productRef)
      if (!productDoc.exists()) throw new Error(`Ürün bulunamadı: ${item.productId}`)
      const data = productDoc.data() as Product
      productsById.set(item.productId, { ref: productRef, data, name: data.name || "Bilinmeyen Ürün" })
    }
    const purchaseItems = items.map((item) => ({
      productId: item.productId,
      productName: productsById.get(item.productId)?.name || "Bilinmeyen Ürün",
      quantity: item.quantity,
      unitCost: item.unitCost,
      expiryDate: item.expiryDate ? Timestamp.fromDate(item.expiryDate) : null,
    }))
    const purchaseData: any = {
      supplierId,
      items: purchaseItems,
      totalAmount,
      timestamp: serverTimestamp(),
      userId,
      productIds: items.map(item => item.productId), // For efficient querying
      isDeleted: false,
    }

    batch.set(purchaseRef, purchaseData)

    // Her ürün için stok ve maliyet güncelle
    for (const item of items) {
      const cachedProduct = productsById.get(item.productId)!
      const productRef = cachedProduct.ref
      const productData = cachedProduct.data
      const oldStock = productData.stock
      const oldAvgCost = productData.averageCost

      // Yeni ağırlıklı ortalama maliyet hesapla
      const newAvgCost = calculateWeightedAverage(
        oldStock,
        oldAvgCost,
        item.quantity,
        item.unitCost
      )


      // Ürünü güncelle
      batch.update(productRef, {
        stock: increment(item.quantity),
        averageCost: newAvgCost,
        lastPurchaseDate: serverTimestamp(),
        lastPurchaseSupplierId: supplierId,
        totalPurchaseCount: increment(1),
        updatedAt: serverTimestamp(),
        ...buildProductReorderUpdate({
          date: statsDate,
          currentStock: oldStock,
          stockDelta: item.quantity,
          existingStats: productData.reorderStats,
        }),
      })
    }

    // Tedarikçi borç bakiyesini artır
    const supplierRef = doc(db, SUPPLIERS_COLLECTION, supplierId)
    batch.update(supplierRef, {
      totalBalance: increment(totalAmount),
      ...buildSupplierActivityUpdate({
        date: statsDate,
        purchaseAmountDelta: totalAmount,
        purchaseCountDelta: 1,
      }),
    })

    // Normal alım başına yalnızca bir ek katalog belge yazımı.
    setSupplierCatalogPurchase(batch, supplierId, purchaseRef.id, purchaseItems, {
      date: statsDate,
    })

    // Tüm işlemleri commit et (atomic)
    await batch.commit()

    return purchaseRef.id
  } catch (error: any) {
    console.error("Satın alma hatası:", error)
    throw error
  }
}

/**
 * Satın alma geçmişini getirir (soft delete edilenler hariç)
 * NOT: Server-side filtering kullanılıyor (composite index gerektirir)
 */
export async function getPurchases(limit = 100): Promise<Purchase[]> {
  try {
    const q = query(
      collection(db, PURCHASES_COLLECTION),
      orderBy("timestamp", "desc"),
      firestoreLimit(limit * 2)
    )

    const snapshot = await getDocs(q)

    return snapshot.docs
      .map((doc) => {
        const data = doc.data()
        return {
          id: doc.id,
          ...data,
          timestamp: (data.timestamp as Timestamp).toDate(),
          items: data.items.map((item: any) => ({
            ...item,
            expiryDate: item.expiryDate ? (item.expiryDate as Timestamp).toDate() : null,
          })),
        } as Purchase
      })
      .filter((p) => !p.isDeleted)
      .slice(0, limit)
  } catch (error: any) {
    console.error("Satın alma geçmişi getirme hatası:", error)
    throw error
  }
}

/**
 * Belirli bir tedarikçinin satın alma geçmişini getirir (soft delete edilenler hariç)
 * NOTE: Server-side filtering kullanılıyor (composite index gerektirir)
 */
export async function getPurchasesBySupplier(
  supplierId: string,
  limit = 50
): Promise<Purchase[]> {
  try {
    // Karmaşık index gerektirmemesi için sadece supplierId ile sorguluyoruz
    // Sıralama ve filtrelemeyi client-side yapıyoruz
    const q = query(
      collection(db, PURCHASES_COLLECTION),
      where("supplierId", "==", supplierId),
      orderBy("timestamp", "desc"),
      firestoreLimit(limit * 2)
    )

    const snapshot = await getDocs(q)

    const purchases = snapshot.docs
      .map((doc) => {
        const data = doc.data()
        return {
          id: doc.id,
          ...data,
          timestamp: (data.timestamp as Timestamp).toDate(),
          items: data.items.map((item: any) => ({
            ...item,
            expiryDate: item.expiryDate ? (item.expiryDate as Timestamp).toDate() : null,
          })),
        } as Purchase
      })
      .filter(p => !p.isDeleted) // Soft delete kontrolü
      .slice(0, limit) // Limit uygulama

    return purchases
  } catch (error: any) {
    console.error("Tedarikçi satın alma geçmişi getirme hatası:", error)
    throw error
  }
}

/**
 * Yakında SKT'si dolacak ürünleri getirir (30 gün içinde)
 * NOT: getPurchases() zaten soft-delete edilmişleri filtreliyor, bu yüzden ek filtreleme gerekmez
 */
export async function getExpiringProducts(): Promise<
  Array<{
    purchase: Purchase
    item: PurchaseItem
    daysUntilExpiry: number
  }>
> {
  try {
    // getPurchases() already filters out soft-deleted purchases
    const purchases = await getPurchases()
    const today = new Date()
    const thirtyDaysLater = new Date()
    thirtyDaysLater.setDate(today.getDate() + 30)

    const expiringItems: Array<{
      purchase: Purchase
      item: PurchaseItem
      daysUntilExpiry: number
    }> = []

    purchases.forEach((purchase) => {
      purchase.items.forEach((item) => {
        if (item.expiryDate) {
          const rawExpiryDate = item.expiryDate as any
          const expiryDate = rawExpiryDate instanceof Date
            ? rawExpiryDate
            : rawExpiryDate?.toDate ? rawExpiryDate.toDate() : new Date(rawExpiryDate)

          // 30 gün içinde dolacaksa
          if (expiryDate <= thirtyDaysLater && expiryDate >= today) {
            const daysUntilExpiry = Math.ceil(
              (expiryDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
            )
            expiringItems.push({
              purchase,
              item,
              daysUntilExpiry,
            })
          }
        }
      })
    })

    // Tarihe göre sırala (en yakın tarih önce)
    return expiringItems.sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry)
  } catch (error: any) {
    console.error("SKT yaklaşan ürünler getirme hatası:", error)
    throw error
  }
}

/**
 * Recalculates product average cost based on FIFO-Estimated method
 * Assumes current stock is composed of the most recent purchases.
 *
 * @param currentAverageCost - Mevcut ortalama maliyet (fallback olarak kullanılır).
 *   Alım kaydı bulunamayan ürünlerde (örn: açık/split child ürünler) maliyetin
 *   yanlışlıkla 0'a düşmesini önler.
 */
export async function recalculateProductCost(
  transaction: Transaction | null,
  productId: string,
  currentStock: number,
  currentAverageCost: number = 0
): Promise<number> {
  // The JS SDK cannot run queries inside a transaction, so purchase history is
  // read outside of it. A purchase saved at the same moment may be missed; at the
  // volume of a single store this is an acceptable trade-off.
  const purchasesRef = collection(db, PURCHASES_COLLECTION)
  const q = query(
    purchasesRef,
    where("productIds", "array-contains", productId),
    orderBy("timestamp", "desc")
  )

  const snapshot = await getDocs(q)
  const purchases = snapshot.docs
    .map(d => ({ ...d.data(), id: d.id } as Purchase))
    .filter(p => !p.isDeleted)

  // If no purchases at all, preserve existing cost (important for split/child products
  // whose cost is derived from parent, not from their own purchase records)
  if (purchases.length === 0) return currentAverageCost

  // Out of stock: use the most recent purchase price
  if (currentStock <= 0) {
    const latestPurchase = purchases[0];
    const item = latestPurchase.items.find(i => i.productId === productId);
    return item ? item.unitCost : 0;
  }

  let remainingStockToPrice = currentStock
  let totalValue = 0

  for (const purchase of purchases) {
    if (remainingStockToPrice <= 0) break

    // Find the item in this purchase
    const item = purchase.items.find(i => i.productId === productId)
    if (!item) continue

    const quantityToUse = Math.min(remainingStockToPrice, item.quantity)
    totalValue += quantityToUse * item.unitCost
    remainingStockToPrice -= quantityToUse
  }

  if (remainingStockToPrice > 0 && purchases.length > 0) {
    // Stock entered without purchase records is priced at the oldest known cost
    const oldestPurchase = purchases[purchases.length - 1]
    const oldestItem = oldestPurchase.items.find(i => i.productId === productId)
    if (oldestItem) {
      totalValue += remainingStockToPrice * oldestItem.unitCost
    }
  }

  return roundToCents(totalValue / currentStock)
}

/**
 * Satın alma kaydını soft delete yapar
 * - Ürün stoklarını geri alır (azaltır)
 * - Ağırlıklı ortalama maliyeti YENİDEN HESAPLAR (FIFO-Estimated)
 * - Tedarikçi borç bakiyesini azaltır
 * - Purchase kaydını soft delete olarak işaretler
 */
export async function deletePurchase(
  purchaseId: string,
  userId: string,
  deletionReason?: string
): Promise<void> {
  try {
    const purchaseRef = doc(db, PURCHASES_COLLECTION, purchaseId)

    // Purchase verisini transaction dışında log için sakla
    let purchaseSnapshot: Purchase | null = null

    await runTransaction(db, async (transaction) => {
      // Phase 1: Purchase'ı oku
      const purchaseDoc = await transaction.get(purchaseRef)

      if (!purchaseDoc.exists()) {
        throw new Error("Satın alma kaydı bulunamadı")
      }

      const purchase = purchaseDoc.data() as Purchase
      const items = purchase.items
      const totalAmount = purchase.totalAmount
      const supplierId = purchase.supplierId

      purchaseSnapshot = { ...purchase, id: purchaseId }

      if (purchase.isDeleted) {
        throw new Error("Bu satın alma kaydı zaten silinmiş")
      }

      // Phase 2: Ürünleri oku ve yeni stokları hesapla
      const productRefs = items.map((item) =>
        doc(db, PRODUCTS_COLLECTION, item.productId)
      )
      const productDocs = await Promise.all(
        productRefs.map((ref) => transaction.get(ref))
      )

      const productUpdates: Array<{
        ref: any
        newStock: number
        productId: string
        currentAverageCost: number
      }> = []

      for (let i = 0; i < items.length; i++) {
        const item = items[i]
        const productDoc = productDocs[i]

        if (productDoc.exists()) {
          const productData = productDoc.data() as Product
          const currentStock = productData.stock
          const newStock = currentStock - item.quantity

          if (newStock < 0) {
            throw new Error(
              `"${item.productName}" ürününün stoğu yetersiz. Mevcut: ${currentStock}, Silinecek: ${item.quantity}`
            )
          }

          productUpdates.push({
            ref: productRefs[i],
            newStock,
            productId: item.productId,
            currentAverageCost: productData.averageCost || 0,
          })
        }
      }

      // Phase 3: Maliyetleri yeniden hesapla (Transaction içinde query yapamadığımız için dışarıdan veri almamız gerekirdi ama
      // burada logic gereği transaction içinde recalculateProductCost çağırıyoruz.
      // recalculateProductCost içinde getDocs kullanıyoruz. Bu transaction lock'ına dahil DEĞİLDİR.
      // Ancak cost hesaplaması "en iyi tahmin" olduğu için kabul edilebilir.)

      const costUpdates: Map<string, number> = new Map()

      // Not: Async işlemleri loop içinde bekliyoruz
      for (const update of productUpdates) {
        // Bu fonksiyon transaction context'ini kullanmıyor çünkü query yapması lazım
        // Transaction'ın tutarlılığını bozmaz, sadece "snapshot isolation" dışına çıkar.
        const newAvgCost = await recalculateProductCost(null, update.productId, update.newStock, update.currentAverageCost)
        costUpdates.set(update.productId, newAvgCost)
      }

      // Phase 4: Yazma işlemleri

      // Ürün güncellemeleri
      for (const update of productUpdates) {
        const item = items.find((candidate) => candidate.productId === update.productId)
        transaction.update(update.ref, {
          stock: update.newStock,
          averageCost: costUpdates.get(update.productId) ?? 0,
          updatedAt: serverTimestamp(),
          ...buildProductReorderUpdate({
            date: purchaseDate(purchase.timestamp),
            currentStock: update.newStock + Number(item?.quantity || 0),
            stockDelta: -Number(item?.quantity || 0),
          }),
        })
      }

      // Tedarikçi borç bakiyesini azalt
      const supplierRef = doc(db, SUPPLIERS_COLLECTION, supplierId)
      transaction.update(supplierRef, {
        totalBalance: increment(-totalAmount),
        ...buildSupplierActivityUpdate({
          date: purchaseDate(purchase.timestamp),
          purchaseAmountDelta: -totalAmount,
          purchaseCountDelta: -1,
        }),
      })

      markSupplierCatalogProductsForRepair(
        transaction,
        supplierId,
        items.map((item) => item.productId)
      )

      // Purchase kaydını SOFT DELETE olarak işaretle
      transaction.update(purchaseRef, {
        isDeleted: true,
        deletedAt: serverTimestamp(),
        deletedBy: userId,
        deletionReason: deletionReason || null,
      })
    })

    if (purchaseSnapshot) {
      await logPurchaseDeletion(purchaseSnapshot, userId, deletionReason)
    }
  } catch (error: any) {
    console.error("Satın alma silme hatası:", error)
    throw error
  }
}

/**
 * Satın alma kaydını günceller
 * - Stokları günceller
 * - Maliyetleri YENİDEN HESAPLAR (FIFO-Estimated)
 */
export async function updatePurchase(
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
  },
  userId?: string
): Promise<void> {
  try {
    const purchaseRef = doc(db, PURCHASES_COLLECTION, purchaseId)

    const supplierChangeLogData = await runTransaction(db, async (transaction) => {
      let supplierChangeLog: {
        oldSupplierId: string
        oldSupplierName?: string
        newSupplierId: string
        newSupplierName?: string
        oldTotalAmount: number
        newTotalAmount: number
        itemCount: number
      } | null = null

      // Phase 1: Mevcut kaydı oku
      const purchaseDoc = await transaction.get(purchaseRef)

      if (!purchaseDoc.exists()) {
        throw new Error("Satın alma kaydı bulunamadı")
      }

      const oldPurchase = purchaseDoc.data() as Purchase
      const oldItems = oldPurchase.items
      const oldTotalAmount = oldPurchase.totalAmount
      const oldSupplierId = oldPurchase.supplierId
      const newSupplierId = updates.supplierId || oldSupplierId
      const isSupplierChanged = Boolean(newSupplierId && newSupplierId !== oldSupplierId)

      let oldSupplierName: string | undefined
      let newSupplierName: string | undefined

      const oldSupplierRef = doc(db, SUPPLIERS_COLLECTION, oldSupplierId)
      const oldSupplierDoc = await transaction.get(oldSupplierRef)
      if (oldSupplierDoc.exists()) {
        oldSupplierName = oldSupplierDoc.data()?.name
      }

      let newSupplierRef = oldSupplierRef
      if (isSupplierChanged) {
        newSupplierRef = doc(db, SUPPLIERS_COLLECTION, newSupplierId)
        const newSupplierDoc = await transaction.get(newSupplierRef)
        if (!newSupplierDoc.exists()) {
          throw new Error("Seçilen yeni tedarikçi bulunamadı")
        }
        newSupplierName = newSupplierDoc.data()?.name

        supplierChangeLog = {
          oldSupplierId,
          oldSupplierName,
          newSupplierId,
          newSupplierName,
          oldTotalAmount,
          newTotalAmount: updates.items.reduce(
            (sum, item) => sum + item.quantity * item.unitCost,
            0
          ),
          itemCount: updates.items.length,
        }
      }

      const newTotalAmount = updates.items.reduce(
        (sum, item) => sum + item.quantity * item.unitCost,
        0
      )

      // Phase 2: Stok değişimlerini hesapla
      const productChanges = new Map<
        string,
        {
          oldQty: number
          newQty: number
          productName: string
        }
      >()

      // Eski items
      for (const oldItem of oldItems) {
        productChanges.set(oldItem.productId, {
          oldQty: oldItem.quantity,
          newQty: 0,
          productName: oldItem.productName,
        })
      }

      // Yeni items
      for (const newItem of updates.items) {
        const existing = productChanges.get(newItem.productId)
        if (existing) {
          existing.newQty = newItem.quantity
        } else {
          productChanges.set(newItem.productId, {
            oldQty: 0,
            newQty: newItem.quantity,
            productName: newItem.productName,
          })
        }
      }

      // Ürünleri oku
      const productIds = Array.from(productChanges.keys())
      const productRefs = productIds.map((id) =>
        doc(db, PRODUCTS_COLLECTION, id)
      )
      const productDocs = await Promise.all(
        productRefs.map((ref) => transaction.get(ref))
      )

      const productUpdates: Array<{
        ref: any
        newStock: number
        productId: string
        currentAverageCost: number
      }> = []

      for (let i = 0; i < productIds.length; i++) {
        const productId = productIds[i]
        const change = productChanges.get(productId)!
        const productDoc = productDocs[i]

        if (!productDoc.exists() && change.newQty > 0) {
          throw new Error(`Ürün bulunamadı: ${productId}`)
        }

        if (productDoc.exists()) {
          const productData = productDoc.data() as Product
          const currentStock = productData.stock
          const netQuantityChange = change.newQty - change.oldQty
          const newStock = currentStock + netQuantityChange

          if (newStock < 0) {
            throw new Error(
              `"${change.productName}" ürününün stoğu yetersiz. Mevcut: ${currentStock}, ` +
              `Net değişim: ${netQuantityChange}, Kalan: ${newStock}.`
            )
          }

          productUpdates.push({
            ref: productRefs[i],
            newStock,
            productId,
            currentAverageCost: productData.averageCost || 0,
          })
        }
      }

      // Phase 3: Maliyetleri yeniden hesapla
      // Maliyet yeniden hesaplanırken bu alımın güncel hali kullanılmalı
      // Ancak `recalculateProductCost` veritabanındaki (eski) purchase'ı okuyacak.
      // Bu yüzden, `recalculateProductCost` fonksiyonunu bu senaryo için modifiye etmemiz veya
      // manuel olarak yönetmemiz lazım.
      // Basit çözüm: Veritabanındaki purchase güncellenmeden önce hesaplama yaparsak yanlış olur.
      // Transaction içinde olduğumuz için, önce purchase'ı güncelleyip sonra hesaplayamayız (read after write sorunu).

      // ÇÖZÜM: `recalculateProductCost` fonksiyonuna "override" parametresi eklemek yerine,
      // hesaplamayı burada manuel yapalım ama `recalculateProductCost` mantığıyla.
      // VEYA: Purchase'ı önce güncelleyip commit edip, sonra ayrı bir işlemde cost'u güncelleyebiliriz? 
      // Hayır, atomic olmalı.

      // EN İYİ ÇÖZÜM: `recalculateProductCost` fonksiyonuna "pendingUpdates" parametresi ekleyelim mi?
      // Hayır, çok karmaşık.
      // Şöyle yapalım: `recalculateProductCost` fonksiyonunu çağırmadan önce,
      // veritabanından gelen purchase listesinde bu purchase'ı bulup memory'de güncelleyelim.

      const costUpdates: Map<string, number> = new Map()

      for (const update of productUpdates) {
        // Geçmişi getir
        const purchasesRef = collection(db, PURCHASES_COLLECTION)
        const q = query(
          purchasesRef,
          where("productIds", "array-contains", update.productId),
          orderBy("timestamp", "desc")
        )
        const snapshot = await getDocs(q)
        let purchases = snapshot.docs
          .map(d => ({ ...d.data(), id: d.id } as Purchase))
          .filter(p => !p.isDeleted)

        // Memory'de bu purchase'ı güncelle
        const purchaseIndex = purchases.findIndex(p => p.id === purchaseId)
        if (purchaseIndex !== -1) {
          // Mevcut purchase'ı güncelle
          const updatedItem = updates.items.find(i => i.productId === update.productId)
          if (updatedItem) {
            // Item varsa güncelle
            const existingPurchase = purchases[purchaseIndex]
            // Maliyet hesabı için yalnızca bu ürünün satırı güncellenir
            const newItems = existingPurchase.items.map(i => {
              if (i.productId === update.productId) {
                return { ...i, quantity: updatedItem.quantity, unitCost: updatedItem.unitCost }
              }
              return i
            })
            // Eğer item yeni eklendiyse? (Update ile yeni item eklenebilir mi? Evet)
            if (!existingPurchase.items.some(i => i.productId === update.productId)) {
              newItems.push({
                productId: updatedItem.productId,
                productName: updatedItem.productName,
                quantity: updatedItem.quantity,
                unitCost: updatedItem.unitCost,
                expiryDate: null // Cost hesabı için önemsiz
              } as any)
            }

            purchases[purchaseIndex] = { ...existingPurchase, items: newItems }
          } else {
            // Item silindiyse (bu purchase'dan çıkarıldıysa)
            // Bu senaryoda purchase listesinde bu item artık yok gibi davranmalı
            const existingPurchase = purchases[purchaseIndex]
            const newItems = existingPurchase.items.filter(i => i.productId !== update.productId)
            purchases[purchaseIndex] = { ...existingPurchase, items: newItems }
          }
        } else {
          // Eğer purchase listede yoksa (örneğin productIds alanı eksikse), manuel olarak ekle
          const updatedItem = updates.items.find(i => i.productId === update.productId)
          if (updatedItem) {
            // Mevcut purchase verisini al (Phase 1'de okumuştuk: oldPurchase)
            // Ancak items listesini güncelleyerek eklemeliyiz
            const newItems = oldItems.map(i => {
              if (i.productId === update.productId) {
                return { ...i, quantity: updatedItem.quantity, unitCost: updatedItem.unitCost }
              }
              return i
            })

            // Eğer yeni eklenen bir ürünse
            if (!oldItems.some(i => i.productId === update.productId)) {
              newItems.push({
                productId: updatedItem.productId,
                productName: updatedItem.productName,
                quantity: updatedItem.quantity,
                unitCost: updatedItem.unitCost,
                expiryDate: null
              } as any)
            }

            const purchaseToAdd: Purchase = {
              ...oldPurchase,
              id: purchaseId,
              items: newItems,
              totalAmount: newTotalAmount, // Yaklaşık değer, cost hesabı için önemsiz
              timestamp: (oldPurchase.timestamp as Timestamp).toDate()
            }

            purchases.push(purchaseToAdd)
            // Tarihe göre yeniden sırala (yeni eklenen araya girebilir)
            purchases.sort((a, b) => {
              const timeA = a.timestamp instanceof Date ? a.timestamp.getTime() : (a.timestamp as any).toMillis()
              const timeB = b.timestamp instanceof Date ? b.timestamp.getTime() : (b.timestamp as any).toMillis()
              return timeB - timeA
            })
          }
        }

        // Hesapla
        let remainingStockToPrice = update.newStock
        let totalValue = 0

        for (const purchase of purchases) {
          if (remainingStockToPrice <= 0) break

          const item = purchase.items.find(i => i.productId === update.productId)
          if (!item) continue

          const quantityToUse = Math.min(remainingStockToPrice, item.quantity)
          totalValue += quantityToUse * item.unitCost
          remainingStockToPrice -= quantityToUse
        }

        // Fallback for remaining stock
        if (remainingStockToPrice > 0 && purchases.length > 0) {
          const oldestPurchase = purchases[purchases.length - 1]
          const oldestItem = oldestPurchase.items.find(i => i.productId === update.productId)
          if (oldestItem) {
            totalValue += remainingStockToPrice * oldestItem.unitCost
          }
        }

        const newAvgCost = update.newStock > 0
          ? (totalValue > 0 ? roundToCents(totalValue / update.newStock) : update.currentAverageCost)
          : 0
        costUpdates.set(update.productId, newAvgCost)
      }

      // Phase 4: Yazma işlemleri
      for (const update of productUpdates) {
        const currentProduct = productDocs[productIds.indexOf(update.productId)]?.data() as Product | undefined
        const productUpdateData: any = {
          stock: update.newStock,
          averageCost: costUpdates.get(update.productId) ?? 0,
          updatedAt: serverTimestamp(),
          ...buildProductReorderUpdate({
            date: purchaseDate(oldPurchase.timestamp),
            currentStock: currentProduct?.stock,
            stockDelta: currentProduct ? update.newStock - currentProduct.stock : 0,
            existingStats: currentProduct?.reorderStats,
          }),
        }

        if (isSupplierChanged) {
          productUpdateData.lastPurchaseSupplierId = newSupplierId
        }

        transaction.update(update.ref, productUpdateData)
      }

      // Tedarikçi bakiyelerini ve istatistiklerini güncelle
      if (isSupplierChanged) {
        // Eski tedarikçiden bu alımı TAMAMEN DÜŞ
        transaction.update(oldSupplierRef, {
          totalBalance: increment(-oldTotalAmount),
          ...buildSupplierActivityUpdate({
            date: purchaseDate(oldPurchase.timestamp),
            purchaseAmountDelta: -oldTotalAmount,
            purchaseCountDelta: -1,
          }),
        })

        markSupplierCatalogProductsForRepair(
          transaction,
          oldSupplierId,
          oldItems.map((item) => item.productId)
        )

        // Yeni tedarikçiye bu alımı EKSİKSİZ EKLE
        transaction.update(newSupplierRef, {
          totalBalance: increment(newTotalAmount),
          ...buildSupplierActivityUpdate({
            date: purchaseDate(oldPurchase.timestamp),
            purchaseAmountDelta: newTotalAmount,
            purchaseCountDelta: 1,
          }),
        })

        setSupplierCatalogPurchase(
          transaction,
          newSupplierId,
          purchaseRef.id,
          updates.items,
          {
            date: purchaseDate(oldPurchase.timestamp),
          }
        )
      } else {
        // Tedarikçi değişmedi - bakiye farkı varsa güncelle
        const balanceDifference = newTotalAmount - oldTotalAmount
        if (balanceDifference !== 0) {
          transaction.update(oldSupplierRef, {
            totalBalance: increment(balanceDifference),
            ...buildSupplierActivityUpdate({
              date: purchaseDate(oldPurchase.timestamp),
              purchaseAmountDelta: balanceDifference,
            }),
          })
        }

        markSupplierCatalogProductsForRepair(
          transaction,
          oldSupplierId,
          Array.from(new Set([...oldItems, ...updates.items].map((item) => item.productId)))
        )
      }

      // Purchase kaydını güncelle
      const updatedPurchaseData: any = {
        supplierId: newSupplierId,
        items: updates.items.map((item) => ({
          productId: item.productId,
          productName: item.productName,
          quantity: item.quantity,
          unitCost: item.unitCost,
          expiryDate: item.expiryDate ? Timestamp.fromDate(item.expiryDate) : null,
        })),
        totalAmount: newTotalAmount,
        updatedAt: serverTimestamp(),
        productIds: updates.items.map(item => item.productId),
      }

      if (userId) {
        updatedPurchaseData.updatedBy = userId
      }

      transaction.update(purchaseRef, updatedPurchaseData)
      return supplierChangeLog
    })

    // Transaction başarıyla tamamlandıktan sonra tedarikçi değişimi logu
    if (supplierChangeLogData && userId) {
      await logPurchaseSupplierChange({
        purchaseId,
        oldSupplierId: supplierChangeLogData.oldSupplierId,
        oldSupplierName: supplierChangeLogData.oldSupplierName,
        newSupplierId: supplierChangeLogData.newSupplierId,
        newSupplierName: supplierChangeLogData.newSupplierName,
        oldTotalAmount: supplierChangeLogData.oldTotalAmount,
        newTotalAmount: supplierChangeLogData.newTotalAmount,
        itemCount: supplierChangeLogData.itemCount,
        userId,
      })
    }
  } catch (error: any) {
    console.error("Satın alma güncelleme hatası:", error)
    throw error
  }
}

/**
 * Belirli bir ürünün satın alma geçmişini getirir
 */
export async function getPurchasesByProduct(
  productId: string,
  limit = 50
): Promise<Purchase[]> {
  try {
    // Ürün detayını hafif tutmak için Firestore tarafında son kayıtlarla sınırlıyoruz.
    const q = query(
      collection(db, PURCHASES_COLLECTION),
      where("productIds", "array-contains", productId),
      orderBy("timestamp", "desc"),
      firestoreLimit(limit)
    )

    const snapshot = await getDocs(q)

    const purchases = snapshot.docs
      .map((doc) => {
        const data = doc.data()
        return {
          id: doc.id,
          ...data,
          timestamp: (data.timestamp as Timestamp).toDate(),
          items: data.items.map((item: any) => ({
            ...item,
            expiryDate: item.expiryDate ? (item.expiryDate as Timestamp).toDate() : null,
          })),
        } as Purchase
      })
      .filter(p => !p.isDeleted) // Soft delete kontrolü

    return purchases
  } catch (error: any) {
    console.error("Ürün satın alma geçmişi getirme hatası:", error)
    throw error
  }
}
