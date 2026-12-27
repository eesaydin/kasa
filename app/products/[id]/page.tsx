"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter, useParams } from "next/navigation"
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Barcode,
  Box,
  ChevronRight,
  CircleCheck,
  Clock,
  Copy,
  Layers,
  Loader2,
  Package,
  Pencil,
  Printer,
  Receipt,
  Scale,
  ShoppingCart,
  Store,
  Tag,
  TrendingUp,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { ListingSwitches } from "@/components/online-listings/listing-switches"
import { useOnlineListingsDialog } from "@/contexts/online-listings-context"
import { useProductsContext } from "@/contexts/products-context"
import { useSuppliersContext } from "@/contexts/suppliers-context"
import { useAuth } from "@/contexts/auth-context"
import { useProductPurchases } from "@/hooks/use-purchases"
import { useProductSales } from "@/hooks/use-sales"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { AddPurchaseModal } from "@/components/add-purchase-modal"
import { EditPurchaseModal } from "@/components/edit-purchase-modal"
import { Purchase, Sale } from "@/types"
import { useToast } from "@/hooks/use-toast"
import { StockAdjustmentModal } from "@/components/stock-adjustment-modal"
import { doc, updateDoc, increment, addDoc, collection, serverTimestamp } from "firebase/firestore"
import { db } from "@/lib/firebase/config"
import { EditCostModal } from "@/components/edit-cost-modal"
import { EditPriceModal } from "@/components/edit-price-modal"
import { ProductPreview } from "@/components/image-preview"
import { ProductImage } from "@/components/product-image"
import { useProductActions } from "@/hooks/use-products"
import { logProductUpdate } from "@/lib/firebase/logs"
import { calculateProfitMargin, calculateMarkup } from "@/lib/utils"
import { formatCurrency, formatNumber, formatPercentage } from "@/lib/utils/number-format"
import { buildProductReorderUpdate } from "@/lib/firebase/reorder-stats"

const INITIAL_VISIBLE_HISTORY_ITEMS = 4
const HISTORY_ITEMS_STEP = 4

function toDate(value: any): Date | null {
  if (!value) return null
  if (value instanceof Date) return value
  if (typeof value.toDate === "function") return value.toDate()
  if (typeof value.seconds === "number") return new Date(value.seconds * 1000)
  return null
}

function formatDate(value: any) {
  const date = toDate(value)
  if (!date) return "Belirsiz"
  return date.toLocaleDateString("tr-TR", { day: "2-digit", month: "short", year: "numeric" })
}

function formatDateTime(value: any) {
  const date = toDate(value)
  if (!date) return "Belirsiz"
  return date.toLocaleString("tr-TR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function getPaymentLabel(paymentType?: Sale["paymentType"]) {
  if (paymentType === "cash") return "Nakit"
  if (paymentType === "card") return "Kart"
  if (paymentType === "credit") return "Veresiye"
  return "Bilinmeyen"
}

function getChannelLabel(sale: Sale) {
  if (!sale.channel || sale.channel === "pos") return "Mağaza"
  if (sale.channel === "trendyol") return "Trendyol"
  if (sale.channel === "getir") return "Getir"
  if (sale.channel === "yemeksepeti") return "Yemeksepeti"
  return sale.channelNote || "Online"
}

export default function ProductDetailPage() {
  const router = useRouter()
  const params = useParams()
  const { toast } = useToast()
  const { user, userProfile } = useAuth()
  const productId = params.id as string

  const [editingPurchase, setEditingPurchase] = useState<Purchase | null>(null)
  const [editingItemIndex, setEditingItemIndex] = useState<number | undefined>(undefined)
  const [showEditModal, setShowEditModal] = useState(false)
  const [showPrintDialog, setShowPrintDialog] = useState(false)
  const [showPurchaseModal, setShowPurchaseModal] = useState(false)
  const [printQuantity, setPrintQuantity] = useState(1)
  const [printFrameSrc, setPrintFrameSrc] = useState<string | null>(null)
  const { notifyDepleted, notifyRestocked } = useOnlineListingsDialog()
  const [showStockAdjustmentModal, setShowStockAdjustmentModal] = useState(false)
  const [showEditCostModal, setShowEditCostModal] = useState(false)
  const [showEditPriceModal, setShowEditPriceModal] = useState(false)
  const [copiedBarcode, setCopiedBarcode] = useState(false)
  const [visibleMovementCount, setVisibleMovementCount] = useState(INITIAL_VISIBLE_HISTORY_ITEMS)
  const [visiblePurchaseCount, setVisiblePurchaseCount] = useState(INITIAL_VISIBLE_HISTORY_ITEMS)
  const [visibleSaleCount, setVisibleSaleCount] = useState(INITIAL_VISIBLE_HISTORY_ITEMS)

  const { products, loading } = useProductsContext()
  const { updateProduct } = useProductActions()
  const { suppliers } = useSuppliersContext()
  const { purchases: rawPurchases, loading: purchasesLoading, refresh: refreshPurchases } = useProductPurchases(productId)
  const { sales: rawSales, loading: salesLoading } = useProductSales(productId)

  const product = products.find((p) => p.id === productId)

  useEffect(() => {
    setVisibleMovementCount(INITIAL_VISIBLE_HISTORY_ITEMS)
    setVisiblePurchaseCount(INITIAL_VISIBLE_HISTORY_ITEMS)
    setVisibleSaleCount(INITIAL_VISIBLE_HISTORY_ITEMS)
  }, [productId])

  const productPurchases = useMemo(() => {
    return rawPurchases
      .map((purchase) => ({
        ...purchase,
        items: purchase.items.filter((item) => item.productId === productId),
      }))
      .filter((purchase) => purchase.items.length > 0)
      .sort((a, b) => (toDate(b.timestamp)?.getTime() || 0) - (toDate(a.timestamp)?.getTime() || 0))
  }, [rawPurchases, productId])

  const productSales = useMemo(() => {
    return rawSales
      .filter((sale) => sale.isDeleted !== true)
      .map((sale) => ({
        ...sale,
        items: sale.items.filter((item) => item.productId === productId),
      }))
      .filter((sale) => sale.items.length > 0)
      .sort((a, b) => (toDate(b.timestamp)?.getTime() || 0) - (toDate(a.timestamp)?.getTime() || 0))
  }, [rawSales, productId])

  const purchaseEntries = useMemo(() => {
    return productPurchases.flatMap((purchase) => {
      const originalPurchase = rawPurchases.find((item) => item.id === purchase.id)
      const supplier = suppliers.find((item) => item.id === purchase.supplierId)

      return purchase.items.map((item, filteredIndex) => {
        const foundIndex = originalPurchase?.items.findIndex((originalItem) => originalItem.productId === item.productId) ?? -1
        const originalIndex = foundIndex >= 0 ? foundIndex : filteredIndex
        return { purchase, item, filteredIndex, originalIndex, supplier, originalPurchase }
      })
    })
  }, [productPurchases, rawPurchases, suppliers])

  const saleEntries = useMemo(() => {
    return productSales.flatMap((sale) =>
      sale.items.map((item, index) => ({
        sale,
        item,
        index,
        profit: item.subtotal - item.quantity * item.unitCost,
      }))
    )
  }, [productSales])

  const stats = useMemo(() => {
    const totalPurchased = purchaseEntries.reduce((sum, entry) => sum + entry.item.quantity, 0)
    const totalSold = saleEntries.reduce((sum, entry) => sum + entry.item.quantity, 0)
    const totalRevenue = saleEntries.reduce((sum, entry) => sum + entry.item.subtotal, 0)
    const totalCost = saleEntries.reduce((sum, entry) => sum + entry.item.quantity * entry.item.unitCost, 0)
    const totalProfit = totalRevenue - totalCost

    return {
      totalPurchased,
      totalSold,
      totalRevenue,
      totalCost,
      totalProfit,
      profitMargin: totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0,
    }
  }, [purchaseEntries, saleEntries])

  const movementEntries = useMemo(() => {
    const purchases = purchaseEntries.map((entry) => ({
      id: `purchase-${entry.purchase.id}-${entry.filteredIndex}`,
      type: "purchase" as const,
      timestamp: toDate(entry.purchase.timestamp),
      title: "Stok girişi",
      description: entry.supplier?.name || "Bilinmeyen tedarikçi",
      quantity: entry.item.quantity,
      amount: entry.item.quantity * entry.item.unitCost,
      unitPrice: entry.item.unitCost,
      raw: entry,
    }))

    const sales = saleEntries.map((entry) => ({
      id: `sale-${entry.sale.id}-${entry.index}`,
      type: "sale" as const,
      timestamp: toDate(entry.sale.timestamp),
      title: getChannelLabel(entry.sale) === "Mağaza" ? "Mağaza satışı" : `${getChannelLabel(entry.sale)} satışı`,
      description: `${getPaymentLabel(entry.sale.paymentType)}${entry.sale.customerName ? ` - ${entry.sale.customerName}` : ""}`,
      quantity: entry.item.quantity,
      amount: entry.item.subtotal,
      unitPrice: entry.item.unitPrice,
      raw: entry,
    }))

    return [...purchases, ...sales].sort((a, b) => (b.timestamp?.getTime() || 0) - (a.timestamp?.getTime() || 0))
  }, [purchaseEntries, saleEntries])

  const visibleMovementEntries = useMemo(
    () => movementEntries.slice(0, visibleMovementCount),
    [movementEntries, visibleMovementCount]
  )

  const visiblePurchaseEntries = useMemo(
    () => purchaseEntries.slice(0, visiblePurchaseCount),
    [purchaseEntries, visiblePurchaseCount]
  )

  const visibleSaleEntries = useMemo(
    () => saleEntries.slice(0, visibleSaleCount),
    [saleEntries, visibleSaleCount]
  )

  const handleEditModalClose = () => {
    setShowEditModal(false)
    setEditingPurchase(null)
    setEditingItemIndex(undefined)
  }

  const handlePrintBarcode = () => {
    if (!product?.barcode) {
      toast({
        title: "Hata",
        description: "Bu ürünün barkodu yok. Önce barkod ekleyin.",
        variant: "destructive",
      })
      return
    }

    if (printQuantity < 1) {
      toast({
        title: "Hata",
        description: "Lütfen geçerli bir adet girin.",
        variant: "destructive",
      })
      return
    }

    setShowPrintDialog(false)
    setPrintFrameSrc(`/barcode-print?product_id=${product.id}&quantity=${printQuantity}&autoprint=true`)

    toast({
      title: "Yazdırılıyor",
      description: "Barkod etiketleri hazırlanıyor...",
    })
  }

  const handleCopyBarcode = async () => {
    if (!product?.barcode) return
    try {
      await navigator.clipboard.writeText(product.barcode)
      setCopiedBarcode(true)
      setTimeout(() => setCopiedBarcode(false), 1600)
    } catch {
      toast({ title: "Hata", description: "Barkod kopyalanamadı.", variant: "destructive" })
    }
  }

  const handleStockAdjustment = async (quantity: number, reason: string) => {
    if (!product) return

    try {
      const productRef = doc(db, "products", product.id)
      await updateDoc(productRef, {
        stock: increment(quantity),
        updatedAt: serverTimestamp(),
        ...buildProductReorderUpdate({
          currentStock: product.stock,
          stockDelta: quantity,
          existingStats: product.reorderStats,
        }),
      })

      const isIncrease = quantity > 0
      const logDescription = isIncrease
        ? `Stok Ekleme (Düzeltme): +${quantity} ${product.unit}`
        : `Stok Düşme (Düzeltme): ${quantity} ${product.unit}`

      await addDoc(collection(db, "logs"), {
        type: "stock_adjustment",
        description: logDescription,
        metadata: {
          productId: product.id,
          productName: product.name,
          quantity: Math.abs(quantity),
          difference: quantity,
          reason,
          oldStock: product.stock,
          newStock: product.stock + quantity,
        },
        userId: user?.uid || "system",
        timestamp: serverTimestamp(),
      })

      toast({
        title: "Başarılı",
        description: "Stok başarıyla güncellendi.",
      })

      const newStock = product.stock + quantity
      if (quantity > 0 && newStock > 0) notifyRestocked([product])
      if (product.stock > 0 && newStock <= 0) notifyDepleted([product])
    } catch (error) {
      console.error("Error adjusting stock:", error)
      toast({
        title: "Hata",
        description: "Stok güncellenirken bir hata oluştu.",
        variant: "destructive",
      })
      throw error
    }
  }

  const handleCostUpdate = async (newCost: number) => {
    if (!product) return

    try {
      await updateProduct(product.id, {
        averageCost: newCost,
      })

      toast({
        title: "Başarılı",
        description: "Birim maliyet güncellendi.",
      })
    } catch (error) {
      console.error("Error updating cost:", error)
      toast({
        title: "Hata",
        description: "Maliyet güncellenirken bir hata oluştu.",
        variant: "destructive",
      })
    }
  }

  const handlePriceUpdate = async (newPrice: number) => {
    if (!product) return

    try {
      await updateProduct(product.id, {
        salePrice: newPrice,
      })

      if (user?.uid) {
        await logProductUpdate(
          product.id,
          product.name,
          product,
          { ...product, salePrice: newPrice },
          user.uid
        )
      }

      toast({
        title: "Başarılı",
        description: "Satış fiyatı güncellendi.",
      })
    } catch (error) {
      console.error("Error updating sale price:", error)
      toast({
        title: "Hata",
        description: "Satış fiyatı güncellenirken bir hata oluştu.",
        variant: "destructive",
      })
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F9FAFB]">
        <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
      </div>
    )
  }

  if (!product) {
    return (
      <div className="min-h-screen bg-[#F9FAFB] flex flex-col items-center justify-center px-4 text-center">
        <AlertTriangle className="w-8 h-8 text-red-500 mb-3" />
        <p className="text-[15px] font-medium text-zinc-900 mb-1">Ürün Bulunamadı</p>
        <p className="text-[13px] text-zinc-500 mb-4">İstediğiniz ürün kaydı silinmiş veya arşivlenmiş olabilir.</p>
        <Button onClick={() => router.push("/products")} variant="outline" className="h-9 text-[13px] bg-white border-zinc-200 rounded-lg">
          Ürün Listesine Dön
        </Button>
      </div>
    )
  }

  const stockValue = product.stock * product.averageCost
  const unitProfit = product.salePrice - product.averageCost
  const profitMargin = product.salePrice > 0 ? calculateProfitMargin(product.salePrice, product.averageCost) : 0
  const markup = product.averageCost > 0 ? calculateMarkup(product.salePrice, product.averageCost) : 0
  const hasMinStock = product.minStockLevel !== null && product.minStockLevel !== undefined
  const minStock = product.minStockLevel ?? 0
  const isCriticalStock = hasMinStock && product.stock <= minStock
  const lastSupplier = suppliers.find((supplier) => supplier.id === product.lastPurchaseSupplierId)
  const lastPurchaseEntry = purchaseEntries[0]
  const lastSaleEntry = saleEntries[0]

  return (
    <div className="min-h-screen bg-[#F9FAFB] text-zinc-900 font-sans">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <div className="flex items-center gap-1.5 mb-6">
          <button
            onClick={() => router.push("/products")}
            className="text-[13px] font-medium text-blue-600 hover:text-blue-700 transition-colors"
          >
            Ürünler
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />
          <span className="text-[13px] text-zinc-500 font-mono">{product.id.substring(0, 8)}...</span>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5 mb-8">
          <div className="flex items-start gap-4 min-w-0">
            <ProductPreview product={product}>
              <div className="w-16 h-16 sm:w-20 sm:h-20 flex-shrink-0">
                <ProductImage
                  product={product}
                  className="h-full w-full rounded-xl border border-zinc-200 bg-white shadow-sm"
                  overlaySize="sm"
                  fallback={
                    <div className="flex h-full w-full items-center justify-center bg-zinc-50">
                      <Package className="w-7 h-7 text-zinc-300" />
                    </div>
                  }
                />
              </div>
            </ProductPreview>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-[28px] sm:text-[32px] font-semibold text-zinc-900 tracking-tight leading-tight break-words">
                  {product.name}
                </h1>
                {product.isArchived ? (
                  <span className="inline-flex items-center px-2.5 py-1 text-[12px] font-medium bg-zinc-100 text-zinc-600 rounded-full border border-zinc-200">
                    Arşiv
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-medium bg-emerald-50 text-emerald-700 rounded-full border border-emerald-200">
                    <CircleCheck className="w-3 h-3" />
                    Aktif
                  </span>
                )}
                {isCriticalStock && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-medium bg-red-50 text-red-700 rounded-full border border-red-200">
                    <AlertTriangle className="w-3 h-3" />
                    Kritik Stok
                  </span>
                )}
              </div>
              <p className="text-[14px] text-zinc-500 mt-1">
                {product.category} / {product.unit}
                {product.weight ? ` / ${formatNumber(product.weight, 2)} kg` : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap lg:flex-nowrap">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowPrintDialog(true)}
              disabled={!product.barcode}
              className="h-9 gap-2 text-[13px] font-medium bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-50 shadow-sm rounded-lg disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" />
              Barkod
            </Button>
            {userProfile?.role === "admin" && (
              <Button
                size="sm"
                onClick={() => setShowPurchaseModal(true)}
                className="h-9 gap-2 text-[13px] font-medium shadow-sm rounded-lg"
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                Alım Gir
              </Button>
            )}
          </div>
        </div>

        <div className="bg-white border border-zinc-200 rounded-lg overflow-hidden shadow-sm mb-8">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-zinc-200">
            <div className="p-6 hover:bg-zinc-50/60 transition-colors">
              <div className="flex items-center justify-between gap-3 mb-3">
                <p className="text-[13px] font-medium text-zinc-500">Mevcut Stok</p>
                <button
                  type="button"
                  onClick={() => setShowStockAdjustmentModal(true)}
                  className="w-7 h-7 flex items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-500 shadow-sm transition-colors hover:bg-zinc-50 hover:text-zinc-900"
                  title="Stok miktarını düzenle"
                  aria-label="Stok miktarını düzenle"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-end gap-2">
                <span className={`text-[38px] font-light tracking-tight leading-none tabular-nums ${isCriticalStock ? "text-red-600" : "text-zinc-900"}`}>
                  {formatNumber(product.stock, product.unit === "adet" ? 0 : 2)}
                </span>
                <span className="text-[13px] text-zinc-500 pb-1.5">{product.unit}</span>
              </div>
              <p className="text-[12px] text-zinc-500 mt-3">
                {hasMinStock ? `Minimum: ${formatNumber(minStock, product.unit === "adet" ? 0 : 2)} ${product.unit}` : "Minimum stok tanımlı değil"}
              </p>
            </div>

            <div className="p-6 hover:bg-zinc-50/60 transition-colors">
              <div className="flex items-center justify-between gap-3 mb-3">
                <p className="text-[13px] font-medium text-zinc-500">Satış Fiyatı</p>
                <button
                  type="button"
                  onClick={() => setShowEditPriceModal(true)}
                  className="w-7 h-7 flex items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-500 shadow-sm transition-colors hover:bg-zinc-50 hover:text-zinc-900"
                  title="Satış fiyatını düzenle"
                  aria-label="Satış fiyatını düzenle"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>
              <span className="text-[38px] font-light tracking-tight leading-none tabular-nums text-zinc-900">
                {formatCurrency(product.salePrice)}
              </span>
              <p className="text-[12px] text-zinc-500 mt-3">
                Birim kar: <span className={unitProfit >= 0 ? "text-emerald-600 font-medium" : "text-red-600 font-medium"}>{formatCurrency(unitProfit)}</span>
              </p>
            </div>

            <div className="p-6 hover:bg-zinc-50/60 transition-colors">
              <div className="flex items-center justify-between gap-3 mb-3">
                <p className="text-[13px] font-medium text-zinc-500">Ortalama Maliyet</p>
                <button
                  type="button"
                  onClick={() => setShowEditCostModal(true)}
                  className="w-7 h-7 flex items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-500 shadow-sm transition-colors hover:bg-zinc-50 hover:text-zinc-900"
                  title="Ortalama maliyeti düzenle"
                  aria-label="Ortalama maliyeti düzenle"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>
              <span className="text-[38px] font-light tracking-tight leading-none tabular-nums text-zinc-900">
                {formatCurrency(product.averageCost)}
              </span>
              <p className="text-[12px] text-zinc-500 mt-3">
                Markup: <span className="font-medium text-blue-600">{product.averageCost > 0 ? formatPercentage(markup) : "N/A"}</span>
              </p>
            </div>

            <div className="p-6 hover:bg-zinc-50/60 transition-colors">
              <p className="text-[13px] font-medium text-zinc-500 mb-3">Toplam Kar</p>
              <span className={`text-[38px] font-light tracking-tight leading-none tabular-nums ${stats.totalProfit >= 0 ? "text-zinc-900" : "text-red-600"}`}>
                {formatCurrency(stats.totalProfit)}
              </span>
              <p className="text-[12px] text-zinc-500 mt-3">
                Marj: <span className={stats.profitMargin >= 0 ? "font-medium text-emerald-600" : "font-medium text-red-600"}>{formatPercentage(stats.profitMargin)}</span>
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 lg:gap-16">
          <div className="lg:col-span-2 space-y-8">
            <section>
              <div className="flex items-center justify-between gap-4 mb-5">
                <h2 className="text-[15px] font-semibold text-zinc-900">Ürün Hareketleri</h2>
                {(purchasesLoading || salesLoading) && <Loader2 className="w-4 h-4 animate-spin text-zinc-400" />}
              </div>

              <div className="relative pb-2">
                <div className="absolute left-[10.5px] top-0 bottom-0 w-px bg-zinc-200" />
                {movementEntries.length === 0 && !purchasesLoading && !salesLoading ? (
                  <div className="pl-10">
                    <p className="text-[13px] text-zinc-500 py-2">Bu ürün için henüz hareket bulunmuyor.</p>
                  </div>
                ) : (
                  <div className="space-y-5">
                    {visibleMovementEntries.map((entry) => {
                      const isPurchase = entry.type === "purchase"
                      const Icon = isPurchase ? ArrowDownLeft : ArrowUpRight
                      return (
                        <div key={entry.id} className="relative flex gap-4 items-start group">
                          <div className={`relative z-10 w-[22px] h-[22px] rounded-full border-2 flex items-center justify-center flex-shrink-0 mt-0.5 ${isPurchase ? "bg-blue-100 border-blue-300" : "bg-emerald-100 border-emerald-300"}`}>
                            <Icon className={`w-3 h-3 ${isPurchase ? "text-blue-600" : "text-emerald-600"}`} />
                          </div>
                          <div className="pt-0.5 flex-1 min-w-0">
                            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-1">
                              <p className="text-[14px] font-medium text-zinc-900 leading-tight">{entry.title}</p>
                              <span className={`text-[14px] font-semibold tabular-nums ${isPurchase ? "text-blue-600" : "text-emerald-600"}`}>
                                {isPurchase ? "+" : "-"}
                                {formatNumber(entry.quantity, product.unit === "adet" ? 0 : 2)} {product.unit}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-[13px] text-zinc-500">
                              <span>{entry.timestamp ? formatDateTime(entry.timestamp) : "Belirsiz tarih"}</span>
                              <span className="w-1 h-1 rounded-full bg-zinc-300" />
                              <span className="truncate max-w-[260px] sm:max-w-md">{entry.description}</span>
                            </div>
                            <div className="mt-2 inline-flex items-center px-2 py-1 bg-zinc-50 border border-zinc-100 rounded text-[12px] font-medium text-zinc-500">
                              {formatCurrency(entry.amount)}
                              <span className="text-zinc-400 mx-1.5">/</span>
                              Birim {formatCurrency(entry.unitPrice)}
                            </div>
                          </div>
                        </div>
                      )
                    })}
                    {movementEntries.length > visibleMovementEntries.length && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setVisibleMovementCount((count) => count + HISTORY_ITEMS_STEP)}
                        className="ml-10 h-8 bg-white border-zinc-200 text-[12px] text-zinc-600 rounded-lg"
                      >
                        Daha fazla hareket göster
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </section>

            <hr className="border-zinc-200" />

            <section>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-[15px] font-semibold text-zinc-900">Satın Alma Geçmişi</h2>
                <span className="text-[12px] font-medium text-zinc-500">{purchaseEntries.length} işlem</span>
              </div>

              {purchasesLoading ? (
                <div className="py-8">
                  <Loader2 className="w-5 h-5 animate-spin text-zinc-400" />
                </div>
              ) : purchaseEntries.length === 0 ? (
                <div className="py-8 text-[13px] text-zinc-500">Henüz satın alma kaydı yok.</div>
              ) : (
                <div className="divide-y divide-zinc-100">
                  {visiblePurchaseEntries.map(({ purchase, item, filteredIndex, originalIndex, supplier, originalPurchase }) => (
                    <div key={`${purchase.id}-${filteredIndex}`} className="flex items-center gap-4 py-4">
                      <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center flex-shrink-0">
                        <ShoppingCart className="w-4 h-4 text-blue-600" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[14px] font-medium text-zinc-900 truncate">{supplier?.name || "Bilinmeyen Tedarikçi"}</p>
                        <p className="text-[12px] text-zinc-500 mt-0.5">
                          {formatDateTime(purchase.timestamp)} / {formatNumber(item.quantity, product.unit === "adet" ? 0 : 2)} {product.unit} x {formatCurrency(item.unitCost)}
                        </p>
                        {item.expiryDate && (
                          <p className="text-[12px] text-zinc-400 mt-0.5">SKT: {formatDate(item.expiryDate)}</p>
                        )}
                      </div>
                      <div className="text-right flex-shrink-0">
                        <p className="text-[14px] font-semibold text-zinc-900 tabular-nums">{formatCurrency(item.quantity * item.unitCost)}</p>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setEditingPurchase(originalPurchase || purchase)
                            setEditingItemIndex(originalIndex)
                            setShowEditModal(true)
                          }}
                          className="mt-2 h-7 px-2.5 text-[11px] bg-white border-zinc-200 rounded-lg"
                        >
                          <Pencil className="w-3 h-3 mr-1.5" />
                          Düzenle
                        </Button>
                      </div>
                    </div>
                  ))}
                  {purchaseEntries.length > visiblePurchaseEntries.length && (
                    <div className="pt-4">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setVisiblePurchaseCount((count) => count + HISTORY_ITEMS_STEP)}
                        className="h-8 bg-white border-zinc-200 text-[12px] text-zinc-600 rounded-lg"
                      >
                        Daha fazla satın alma göster
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </section>

            <hr className="border-zinc-200" />

            <section>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-[15px] font-semibold text-zinc-900">Satış Geçmişi</h2>
                <span className="text-[12px] font-medium text-zinc-500">{saleEntries.length} işlem</span>
              </div>

              {salesLoading ? (
                <div className="py-8">
                  <Loader2 className="w-5 h-5 animate-spin text-zinc-400" />
                </div>
              ) : saleEntries.length === 0 ? (
                <div className="py-8 text-[13px] text-zinc-500">Henüz satış kaydı yok.</div>
              ) : (
                <div className="divide-y divide-zinc-100">
                  {visibleSaleEntries.map(({ sale, item, index, profit }) => (
                    <button
                      key={`${sale.id}-${index}`}
                      type="button"
                      onClick={() => router.push(`/refund/${sale.id}`)}
                      className="w-full flex items-center gap-4 py-4 text-left hover:bg-zinc-50/70 -mx-3 px-3 rounded-lg transition-colors"
                    >
                      <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-100 flex items-center justify-center flex-shrink-0">
                        <Receipt className="w-4 h-4 text-emerald-600" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[14px] font-medium text-zinc-900 truncate">{getChannelLabel(sale)} / {getPaymentLabel(sale.paymentType)}</p>
                        <p className="text-[12px] text-zinc-500 mt-0.5">
                          {formatDateTime(sale.timestamp)} / {formatNumber(item.quantity, product.unit === "adet" ? 0 : 2)} {product.unit} x {formatCurrency(item.unitPrice)}
                        </p>
                        {sale.customerName && <p className="text-[12px] text-zinc-400 mt-0.5">{sale.customerName}</p>}
                      </div>
                      <div className="text-right flex-shrink-0">
                        <p className="text-[14px] font-semibold text-zinc-900 tabular-nums">{formatCurrency(item.subtotal)}</p>
                        <p className={`text-[12px] font-medium mt-1 ${profit >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                          Kar {formatCurrency(profit)}
                        </p>
                      </div>
                    </button>
                  ))}
                  {saleEntries.length > visibleSaleEntries.length && (
                    <div className="pt-4">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setVisibleSaleCount((count) => count + HISTORY_ITEMS_STEP)}
                        className="h-8 bg-white border-zinc-200 text-[12px] text-zinc-600 rounded-lg"
                      >
                        Daha fazla satış göster
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>

          <aside className="lg:col-span-1">
            <div className="lg:sticky lg:top-8 space-y-7 lg:border-l lg:border-zinc-200 lg:pl-10 border-t border-zinc-200 pt-8 lg:border-t-0 lg:pt-0">
              <section>
                <h3 className="text-[15px] font-semibold text-zinc-900 mb-4">Online Satış</h3>
                <ListingSwitches products={[product]} showNames={false} />
              </section>

              <hr className="border-zinc-200" />

              <section>
                <h3 className="text-[15px] font-semibold text-zinc-900 mb-4">Stok Durumu</h3>
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] text-zinc-500">Stok Değeri</span>
                    <span className="text-[13px] text-zinc-900 font-semibold tabular-nums">{formatCurrency(stockValue)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] text-zinc-500">Toplam Alınan</span>
                    <span className="text-[13px] text-zinc-900">{formatNumber(stats.totalPurchased, product.unit === "adet" ? 0 : 2)} {product.unit}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] text-zinc-500">Toplam Satılan</span>
                    <span className="text-[13px] text-zinc-900">{formatNumber(stats.totalSold, product.unit === "adet" ? 0 : 2)} {product.unit}</span>
                  </div>
                  <div className="flex items-center justify-between pt-3 border-t border-zinc-200">
                    <span className="text-[13px] text-zinc-700 font-medium">Satış Cirosu</span>
                    <span className="text-[14px] text-zinc-900 font-semibold tabular-nums">{formatCurrency(stats.totalRevenue)}</span>
                  </div>
                </div>
              </section>

              <hr className="border-zinc-200" />

              <section>
                <h3 className="text-[15px] font-semibold text-zinc-900 mb-4">Fiyat Analizi</h3>
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] text-zinc-500">Birim Kar</span>
                    <span className={`text-[13px] font-semibold tabular-nums ${unitProfit >= 0 ? "text-emerald-600" : "text-red-600"}`}>{formatCurrency(unitProfit)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] text-zinc-500">Kar Marjı</span>
                    <span className="text-[13px] text-emerald-600 font-semibold">{product.salePrice > 0 ? formatPercentage(profitMargin) : "N/A"}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] text-zinc-500">Markup / ROI</span>
                    <span className="text-[13px] text-blue-600 font-semibold">{product.averageCost > 0 ? formatPercentage(markup) : "N/A"}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] text-zinc-500">Satılan Maliyet</span>
                    <span className="text-[13px] text-zinc-900 tabular-nums">{formatCurrency(stats.totalCost)}</span>
                  </div>
                </div>
              </section>

              <hr className="border-zinc-200" />

              <section>
                <h3 className="text-[15px] font-semibold text-zinc-900 mb-4">Ürün Kimliği</h3>
                <div className="space-y-5">
                  <div>
                    <p className="text-[12px] font-medium text-zinc-500 uppercase tracking-wider mb-1">Barkod</p>
                    {product.barcode ? (
                      <div className="flex items-center gap-2">
                        <Barcode className="w-4 h-4 text-zinc-500" />
                        <p className="text-[13px] font-mono text-zinc-700 break-all">{product.barcode}</p>
                        <button
                          type="button"
                          onClick={handleCopyBarcode}
                          className="flex-shrink-0 w-6 h-6 flex items-center justify-center rounded hover:bg-zinc-100 transition-colors"
                          title="Kopyala"
                        >
                          {copiedBarcode ? <CircleCheck className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3 text-zinc-400" />}
                        </button>
                      </div>
                    ) : (
                      <p className="text-[13px] text-zinc-500">Barkod tanımlı değil</p>
                    )}
                  </div>

                  <div>
                    <p className="text-[12px] font-medium text-zinc-500 uppercase tracking-wider mb-1">Kategori / Birim</p>
                    <div className="flex items-center gap-2">
                      <Tag className="w-4 h-4 text-zinc-500" />
                      <span className="text-[14px] text-zinc-900">{product.category} / {product.unit}</span>
                    </div>
                  </div>

                  {product.weight && (
                    <div>
                      <p className="text-[12px] font-medium text-zinc-500 uppercase tracking-wider mb-1">Ağırlık</p>
                      <div className="flex items-center gap-2">
                        <Scale className="w-4 h-4 text-zinc-500" />
                        <span className="text-[14px] text-zinc-900">{formatNumber(product.weight, 2)} kg</span>
                      </div>
                    </div>
                  )}

                  {product.isSplittable && (
                    <div>
                      <p className="text-[12px] font-medium text-zinc-500 uppercase tracking-wider mb-1">Bölünme Durumu</p>
                      <div className="flex items-center gap-2">
                        <Layers className="w-4 h-4 text-zinc-500" />
                        <span className="text-[14px] text-zinc-900">Bölünebilir ürün</span>
                      </div>
                    </div>
                  )}
                </div>
              </section>

              <hr className="border-zinc-200" />

              <section>
                <h3 className="text-[15px] font-semibold text-zinc-900 mb-4">Tedarik ve Tarihler</h3>
                <div className="space-y-4">
                  <div className="flex items-start gap-2">
                    <Store className="w-4 h-4 text-zinc-500 mt-0.5" />
                    <div>
                      <p className="text-[12px] font-medium text-zinc-500 uppercase tracking-wider">Son Tedarikçi</p>
                      <p className="text-[14px] text-zinc-900 mt-1">{lastSupplier?.name || product.supplierName || lastPurchaseEntry?.supplier?.name || "Belirsiz"}</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <Clock className="w-4 h-4 text-zinc-500 mt-0.5" />
                    <div>
                      <p className="text-[12px] font-medium text-zinc-500 uppercase tracking-wider">Son Alım</p>
                      <p className="text-[14px] text-zinc-900 mt-1">{formatDate(product.lastPurchaseDate || lastPurchaseEntry?.purchase.timestamp)}</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <TrendingUp className="w-4 h-4 text-zinc-500 mt-0.5" />
                    <div>
                      <p className="text-[12px] font-medium text-zinc-500 uppercase tracking-wider">Son Satış</p>
                      <p className="text-[14px] text-zinc-900 mt-1">{lastSaleEntry ? formatDate(lastSaleEntry.sale.timestamp) : "Satış yok"}</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <Box className="w-4 h-4 text-zinc-500 mt-0.5" />
                    <div>
                      <p className="text-[12px] font-medium text-zinc-500 uppercase tracking-wider">Oluşturulma</p>
                      <p className="text-[14px] text-zinc-900 mt-1">{formatDate(product.createdAt)}</p>
                    </div>
                  </div>
                </div>
              </section>

            </div>
          </aside>
        </div>
      </div>

      <Dialog open={showPrintDialog} onOpenChange={setShowPrintDialog}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Barkod Yazdır</DialogTitle>
            <DialogDescription>
              "{product.name}" ürünü için kaç adet barkod etiketi yazdırmak istiyorsunuz?
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-4 items-center gap-4">
              <Label htmlFor="quantity" className="text-right">
                Adet
              </Label>
              <Input
                id="quantity"
                type="number"
                min="1"
                value={printQuantity}
                onChange={(e) => setPrintQuantity(parseInt(e.target.value) || 1)}
                className="col-span-3"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowPrintDialog(false)}>
              İptal
            </Button>
            <Button onClick={handlePrintBarcode}>
              <Printer className="w-4 h-4 mr-2" />
              Yazdır
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {printFrameSrc && (
        <iframe
          src={printFrameSrc}
          className="pointer-events-none fixed left-[-10000px] top-0 h-px w-px opacity-0"
          title="print-frame"
        />
      )}

      <AddPurchaseModal
        open={showPurchaseModal}
        onOpenChange={setShowPurchaseModal}
        preSelectedProductId={product.id}
        onSuccess={refreshPurchases}
      />

      <EditPurchaseModal
        open={showEditModal}
        onOpenChange={handleEditModalClose}
        purchase={editingPurchase}
        editItemIndex={editingItemIndex}
        onSuccess={refreshPurchases}
      />

      <StockAdjustmentModal
        open={showStockAdjustmentModal}
        onOpenChange={setShowStockAdjustmentModal}
        onConfirm={handleStockAdjustment}
        productName={product.name}
        currentStock={product.stock}
        unit={product.unit}
      />

      <EditCostModal
        open={showEditCostModal}
        onOpenChange={setShowEditCostModal}
        onConfirm={handleCostUpdate}
        currentCost={product.averageCost}
        productName={product.name}
      />

      <EditPriceModal
        open={showEditPriceModal}
        onOpenChange={setShowEditPriceModal}
        onConfirm={handlePriceUpdate}
        currentPrice={product.salePrice}
        productName={product.name}
      />
    </div>
  )
}
