"use client"

import { useState, useRef, useMemo, useEffect, Suspense, useCallback } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import {
  ArrowLeft,
  Printer,
  Plus,
  Minus,
  Search,
  Trash2,
  RotateCcw,
  Package,
  ChevronRight,
  Check,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { useProductsContext } from "@/contexts/products-context"
import { useProductSearchRanking } from "@/contexts/product-search-ranking-context"
import { useAuth } from "@/contexts/auth-context"
import { searchProducts } from "@/lib/search"
import { ProductImage } from "@/components/product-image"
import { formatCurrency } from "@/lib/utils/number-format"
import Barcode from "react-barcode"
import { brand } from "@/lib/brand"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

interface SelectedProduct {
  id: string
  name: string
  customName?: string
  barcode: string | null
  salePrice: number
  quantity: number
  imageUrl?: string | null
  imageOverlayEnabled?: boolean
  imageOverlayText?: string | null
  category?: string
}

const CUSTOM_NAMES_STORAGE_KEY = "kasa_barcode_custom_names"
const LEGACY_CUSTOM_NAMES_STORAGE_KEY = "dumapos_barcode_custom_names"

function getSavedCustomNames(): Record<string, string> {
  if (typeof window === "undefined") return {}
  try {
    const raw =
      localStorage.getItem(CUSTOM_NAMES_STORAGE_KEY) ??
      localStorage.getItem(LEGACY_CUSTOM_NAMES_STORAGE_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function getSavedCustomName(productId: string): string | undefined {
  const names = getSavedCustomNames()
  return names[productId]
}

function saveSavedCustomName(productId: string, name: string) {
  if (typeof window === "undefined") return
  try {
    const names = getSavedCustomNames()
    if (name.trim()) {
      names[productId] = name.trim()
    } else {
      delete names[productId]
    }
    localStorage.setItem(CUSTOM_NAMES_STORAGE_KEY, JSON.stringify(names))
  } catch {}
}

function removeSavedCustomName(productId: string) {
  if (typeof window === "undefined") return
  try {
    const names = getSavedCustomNames()
    delete names[productId]
    localStorage.setItem(CUSTOM_NAMES_STORAGE_KEY, JSON.stringify(names))
  } catch {}
}

const BARCODE_SHEET = {
  widthMm: 210,
  heightMm: 297,
  columns: 3,
  rows: 7,
  marginTopMm: 0,
  marginRightMm: 0,
  marginBottomMm: 0,
  marginLeftMm: 0,
  columnGapMm: 0,
  rowGapMm: 0,
} as const

const BARCODE_ARTWORK = {
  widthMm: 52,
  heightMm: 9,
} as const

const LABELS_PER_PAGE = BARCODE_SHEET.columns * BARCODE_SHEET.rows
const LABEL_WIDTH_MM =
  (BARCODE_SHEET.widthMm -
    BARCODE_SHEET.marginLeftMm -
    BARCODE_SHEET.marginRightMm -
    BARCODE_SHEET.columnGapMm * (BARCODE_SHEET.columns - 1)) /
  BARCODE_SHEET.columns
const LABEL_HEIGHT_MM =
  (BARCODE_SHEET.heightMm -
    BARCODE_SHEET.marginTopMm -
    BARCODE_SHEET.marginBottomMm -
    BARCODE_SHEET.rowGapMm * (BARCODE_SHEET.rows - 1)) /
  BARCODE_SHEET.rows

const mm = (value: number) => `${Number(value.toFixed(4))}mm`

function parsePrintQuantity(value: string | null) {
  const quantity = Number.parseInt(value ?? "", 10)
  return Number.isFinite(quantity) ? Math.max(1, quantity) : 1
}

async function waitForPrintAssets(root: HTMLElement | null) {
  if (!root) return

  const images = Array.from(root.querySelectorAll("img"))

  await Promise.all(
    images.map(
      (image) =>
        new Promise<void>((resolve) => {
          if (image.complete) {
            resolve()
            return
          }

          const done = () => resolve()
          image.addEventListener("load", done, { once: true })
          image.addEventListener("error", done, { once: true })
        })
    )
  )

  await document.fonts?.ready.catch(() => undefined)
}

function BarcodePrintContent() {
  const [selectedProducts, setSelectedProducts] = useState<SelectedProduct[]>([])
  const [searchTerm, setSearchTerm] = useState("")
  const [categoryFilter, setCategoryFilter] = useState<string>("all")
  const printRef = useRef<HTMLDivElement>(null)
  const printTimeoutRef = useRef<number | null>(null)
  const autoPrintRequestRef = useRef<string | null>(null)

  const { products, loading } = useProductsContext()
  const { salesRankByProductId } = useProductSearchRanking()
  const { userProfile, loading: authLoading } = useAuth()
  const router = useRouter()
  const searchParams = useSearchParams()

  const isAdmin = userProfile?.role === "admin"

  const schedulePrint = useCallback(() => {
    if (printTimeoutRef.current) {
      window.clearTimeout(printTimeoutRef.current)
    }

    printTimeoutRef.current = window.setTimeout(() => {
      printTimeoutRef.current = null

      void waitForPrintAssets(printRef.current).then(() => {
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => window.print())
        })
      })
    }, 250)
  }, [])

  useEffect(() => {
    return () => {
      if (printTimeoutRef.current) {
        window.clearTimeout(printTimeoutRef.current)
      }
    }
  }, [])

  // Kategoriler listesi
  const categories = useMemo(() => {
    const cats = new Set<string>()
    products.forEach((p) => {
      if (p.category) cats.add(p.category)
    })
    return Array.from(cats).sort((a, b) => a.localeCompare(b, "tr"))
  }, [products])

  // URL parametrelerini kontrol et ve varsa ürünü seç
  useEffect(() => {
    if (!isAdmin) return

    const productId = searchParams.get("product_id")
    const quantityStr = searchParams.get("quantity")
    const autoPrint = searchParams.get("autoprint") === "true"

    if (productId && products.length > 0) {
      const product = products.find(p => p.id === productId)
      if (product && product.barcode) {
        const quantity = parsePrintQuantity(quantityStr)
        const requestKey = `${productId}:${quantity}`

        setSelectedProducts((prev) => {
          const existing = prev.find(p => p.id === productId)

          if (existing) {
            if (existing.quantity === quantity) return prev
            return prev.map((p) => (p.id === productId ? { ...p, quantity } : p))
          }

          const savedName = getSavedCustomName(product.id)
          return [
            {
              id: product.id,
              name: product.name,
              customName: savedName || product.name,
              barcode: product.barcode,
              salePrice: product.salePrice,
              quantity: quantity,
              imageUrl: product.imageUrl,
              imageOverlayEnabled: product.imageOverlayEnabled,
              imageOverlayText: product.imageOverlayText,
              category: product.category,
            },
            ...prev,
          ]
        })

        if (autoPrint && autoPrintRequestRef.current !== requestKey) {
          autoPrintRequestRef.current = requestKey
          schedulePrint()
        }
      }
    }
  }, [isAdmin, searchParams, products, schedulePrint])

  // Sadece barkodu olan ürünleri göster ve arama yap (doğal sıralama)
  const productsWithBarcode = useMemo(() => {
    return searchProducts(products, searchTerm, {
      mode: "products",
      filters: [
        (product) => Boolean(product.barcode),
        ...(categoryFilter !== "all" ? [(product: any) => product.category === categoryFilter] : []),
      ],
      salesRankByProductId,
    })
  }, [products, searchTerm, categoryFilter, salesRankByProductId])

  const toggleProduct = (productId: string) => {
    const product = products.find((p) => p.id === productId)
    if (!product || !product.barcode) return

    const existingIndex = selectedProducts.findIndex((p) => p.id === productId)

    if (existingIndex >= 0) {
      setSelectedProducts(selectedProducts.filter((p) => p.id !== productId))
    } else {
      const savedName = getSavedCustomName(product.id)
      setSelectedProducts([
        {
          id: product.id,
          name: product.name,
          customName: savedName || product.name,
          barcode: product.barcode,
          salePrice: product.salePrice,
          quantity: 1,
          imageUrl: product.imageUrl,
          imageOverlayEnabled: product.imageOverlayEnabled,
          imageOverlayText: product.imageOverlayText,
          category: product.category,
        },
        ...selectedProducts,
      ])
    }
  }

  const updateQuantity = (productId: string, delta: number) => {
    setSelectedProducts(
      selectedProducts.map((p) => {
        if (p.id === productId) {
          const newQuantity = Math.max(1, p.quantity + delta)
          return { ...p, quantity: newQuantity }
        }
        return p
      })
    )
  }

  const setQuantity = (productId: string, value: number) => {
    const qty = Number.isFinite(value) ? Math.max(1, Math.min(999, Math.floor(value))) : 1
    setSelectedProducts((prev) =>
      prev.map((p) => (p.id === productId ? { ...p, quantity: qty } : p))
    )
  }

  const updateCustomName = (productId: string, customName: string) => {
    setSelectedProducts((prev) =>
      prev.map((p) => (p.id === productId ? { ...p, customName } : p))
    )
    saveSavedCustomName(productId, customName)
  }

  const resetCustomName = (productId: string) => {
    const product = products.find((p) => p.id === productId)
    const defaultName = product?.name || ""
    setSelectedProducts((prev) =>
      prev.map((p) => (p.id === productId ? { ...p, customName: defaultName } : p))
    )
    removeSavedCustomName(productId)
  }

  const handlePrint = () => schedulePrint()

  // Yazdırılacak etiketleri oluştur
  const labels = useMemo(
    () =>
      selectedProducts.flatMap((product) =>
        Array.from({ length: product.quantity }, () => product)
      ),
    [selectedProducts]
  )

  const labelPages = useMemo(() => {
    const pages: SelectedProduct[][] = []

    for (let i = 0; i < labels.length; i += LABELS_PER_PAGE) {
      pages.push(labels.slice(i, i + LABELS_PER_PAGE))
    }

    return pages
  }, [labels])

  useEffect(() => {
    const root = printRef.current
    if (!root) return

    root.querySelectorAll(".label-barcode-svg").forEach((svg) => {
      svg.setAttribute("preserveAspectRatio", "xMidYMid meet")
      svg.setAttribute("focusable", "false")
    })
  }, [labelPages])

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F9FAFB] flex items-center justify-center">
        <div className="text-[13px] text-zinc-500 font-medium">Yükleniyor...</div>
      </div>
    )
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#F9FAFB] flex flex-col items-center justify-center p-6 text-center">
        <p className="text-[15px] font-medium text-zinc-900 mb-1">Erişim Yetkiniz Yok</p>
        <p className="text-[13px] text-zinc-500 mb-4">Bu sayfayı görüntülemek için yönetici yetkisi gerekmektedir.</p>
        <Button onClick={() => router.push("/products")} variant="outline" className="h-9 text-[13px] bg-white border-zinc-200 rounded-lg">
          Ürün Listesine Dön
        </Button>
      </div>
    )
  }

  return (
    <div className="barcode-print-root min-h-screen bg-[#F9FAFB] text-zinc-900 font-sans">
      {/* No-print: Interactive UI */}
      <div className="no-print">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {/* Breadcrumb */}
          <div className="flex items-center gap-1.5 mb-5">
            <button
              onClick={() => router.push("/products")}
              className="text-[13px] font-medium text-blue-600 hover:text-blue-700 transition-colors flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Ürünler
            </button>
            <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />
            <span className="text-[13px] text-zinc-500 font-medium">Barkod Yazdırma</span>
          </div>

          {/* Page Header */}
          <div className="flex items-center justify-between gap-4 mb-6">
            <h1 className="text-[26px] sm:text-[28px] font-semibold text-zinc-900 tracking-tight">
              Barkod Yazdırma
            </h1>
            <Button
              onClick={handlePrint}
              disabled={labels.length === 0}
              className="h-9 px-4 text-[13px] bg-blue-600 hover:bg-blue-700 text-white rounded-lg shadow-sm font-medium transition-colors disabled:opacity-50"
            >
              <Printer className="w-4 h-4 mr-2" />
              Yazdır {labels.length > 0 && `(${labels.length})`}
            </Button>
          </div>

          {/* 1. KISIM: Yazdırılacak Ürünler (Yalnızca ürün seçildiğinde sade ve şık olarak gösterilir) */}
          {selectedProducts.length > 0 && (
            <div className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden mb-6">
              <div className="px-4 py-3 border-b border-zinc-100 flex items-center justify-between bg-white">
                <div className="flex items-center gap-2">
                  <h2 className="text-[14px] font-semibold text-zinc-900">
                    Yazdırılacak Barkodlar
                  </h2>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-100">
                    {labels.length} etiket
                  </span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedProducts([])}
                  className="h-7.5 px-2 text-[12px] text-zinc-500 hover:text-red-600 hover:bg-red-50 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5 mr-1" />
                  Temizle
                </Button>
              </div>

              <div className="overflow-x-auto">
                <Table>
                  <TableHeader className="bg-zinc-50/70 border-b border-zinc-200">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="w-[300px] text-[12px] font-semibold text-zinc-500">Ürün</TableHead>
                      <TableHead className="min-w-[280px] text-[12px] font-semibold text-zinc-500">Etiket İsmi</TableHead>
                      <TableHead className="w-32 text-[12px] font-semibold text-zinc-500">Barkod</TableHead>
                      <TableHead className="w-24 text-right text-[12px] font-semibold text-zinc-500">Fiyat</TableHead>
                      <TableHead className="w-44 text-center text-[12px] font-semibold text-zinc-500">Adet</TableHead>
                      <TableHead className="w-12 text-center"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {selectedProducts.map((product) => {
                      const isCustom = product.customName !== undefined && product.customName !== product.name
                      return (
                        <TableRow key={product.id} className="border-b border-zinc-100 hover:bg-zinc-50/50 transition-colors text-[13px]">
                          {/* Ürün */}
                          <TableCell>
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 flex-shrink-0">
                                <ProductImage
                                  product={{
                                    imageUrl: product.imageUrl || null,
                                    name: product.name,
                                    imageOverlayEnabled: product.imageOverlayEnabled,
                                    imageOverlayText: product.imageOverlayText,
                                  }}
                                  className="h-8 w-8 rounded-lg border border-zinc-200 bg-white object-cover"
                                  overlaySize="sm"
                                  fallback={
                                    <div className="flex h-full w-full items-center justify-center bg-zinc-50 text-zinc-300">
                                      <Package className="w-3.5 h-3.5" />
                                    </div>
                                  }
                                />
                              </div>
                              <span className="font-medium text-zinc-900 truncate" title={product.name}>
                                {product.name}
                              </span>
                            </div>
                          </TableCell>

                          {/* Etiket İsmi */}
                          <TableCell>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={product.customName !== undefined ? product.customName : product.name}
                                onChange={(e) => updateCustomName(product.id, e.target.value)}
                                placeholder={product.name}
                                className="h-8 px-2.5 w-full text-[13px] bg-white border border-zinc-200 rounded-lg text-zinc-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 font-medium transition-all"
                              />
                              {isCustom && (
                                <button
                                  type="button"
                                  onClick={() => resetCustomName(product.id)}
                                  className="h-8 px-2 text-[11px] text-zinc-500 hover:text-zinc-800 hover:bg-zinc-100 border border-zinc-200 rounded-lg flex items-center gap-1 shrink-0 transition-colors"
                                  title="Orijinal isme dön"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  Sıfırla
                                </button>
                              )}
                            </div>
                          </TableCell>

                          {/* Barkod */}
                          <TableCell>
                            <span className="font-mono text-[11px] text-zinc-600 bg-zinc-100 px-1.5 py-0.5 rounded">
                              {product.barcode}
                            </span>
                          </TableCell>

                          {/* Fiyat */}
                          <TableCell className="text-right font-medium text-zinc-800">
                            {formatCurrency(product.salePrice)}
                          </TableCell>

                          {/* Adet */}
                          <TableCell>
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => updateQuantity(product.id, -1)}
                                disabled={product.quantity <= 1}
                                className="h-7.5 w-7.5 rounded-md border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-600 disabled:opacity-40 flex items-center justify-center transition-colors"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <input
                                type="number"
                                min={1}
                                max={999}
                                value={product.quantity}
                                onChange={(e) => setQuantity(product.id, Number.parseInt(e.target.value, 10))}
                                className="h-7.5 w-12 text-center text-[12px] font-semibold bg-white border border-zinc-200 rounded-md text-zinc-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
                              />
                              <button
                                type="button"
                                onClick={() => updateQuantity(product.id, 1)}
                                className="h-7.5 w-7.5 rounded-md border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-600 flex items-center justify-center transition-colors"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => updateQuantity(product.id, 21)}
                                className="h-7.5 px-2 text-[11px] font-semibold rounded-md bg-zinc-100 hover:bg-zinc-200 text-zinc-700 transition-colors ml-0.5"
                                title="21 adet ekle"
                              >
                                +21
                              </button>
                            </div>
                          </TableCell>

                          {/* Kaldır */}
                          <TableCell className="text-center">
                            <button
                              type="button"
                              onClick={() => toggleProduct(product.id)}
                              className="h-7 w-7 rounded-md text-zinc-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center mx-auto transition-colors"
                              title="Kaldır"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}

          {/* 2. KISIM: Barkodlu Ürünler Kataloğu */}
          <div className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden">
            {/* Filtre ve Arama Alanı */}
            <div className="px-4 py-3 border-b border-zinc-100 flex flex-wrap items-center gap-3">
              {/* Arama Input */}
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-400" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Ürün adı veya barkod..."
                  className="h-8 pl-8 pr-3 w-[220px] sm:w-[260px] text-[13px] bg-white border border-zinc-200 rounded-lg text-zinc-700 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all"
                />
              </div>

              {/* Kategori Filtresi */}
              <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                <SelectTrigger className="h-8 w-auto min-w-[140px] text-[13px] bg-white border-zinc-200 rounded-lg shadow-none hover:border-zinc-300 focus:ring-blue-500/20 focus:border-blue-400">
                  <SelectValue placeholder="Tüm Kategoriler" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tüm Kategoriler</SelectItem>
                  {categories.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {cat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <div className="flex-1" />

              <span className="text-[12px] text-zinc-400">
                {productsWithBarcode.length} ürün
              </span>
            </div>

            {loading ? (
              <div className="text-center py-16 text-[13px] text-zinc-400">Yükleniyor...</div>
            ) : productsWithBarcode.length === 0 ? (
              <div className="text-center py-12 px-4">
                <Package className="w-8 h-8 text-zinc-300 mx-auto mb-2" />
                <p className="text-[13px] font-medium text-zinc-700">
                  {searchTerm || categoryFilter !== "all"
                    ? "Uygun ürün bulunamadı"
                    : "Barkodlu ürün bulunamadı."}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader className="bg-zinc-50/70 border-b border-zinc-200">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="w-12 text-center text-[12px] font-semibold text-zinc-500">Seç</TableHead>
                      <TableHead className="text-[12px] font-semibold text-zinc-500">Ürün</TableHead>
                      <TableHead className="w-36 text-[12px] font-semibold text-zinc-500">Barkod</TableHead>
                      <TableHead className="w-32 text-[12px] font-semibold text-zinc-500">Kategori</TableHead>
                      <TableHead className="w-28 text-right text-[12px] font-semibold text-zinc-500">Fiyat</TableHead>
                      <TableHead className="w-28 text-center text-[12px] font-semibold text-zinc-500"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {productsWithBarcode.map((product) => {
                      const selected = selectedProducts.find((p) => p.id === product.id)

                      return (
                        <TableRow
                          key={product.id}
                          className={`border-b border-zinc-100 transition-colors text-[13px] ${
                            selected ? "bg-blue-50/30 hover:bg-blue-50/50" : "hover:bg-zinc-50/60"
                          }`}
                        >
                          {/* Checkbox */}
                          <TableCell className="text-center">
                            <input
                              type="checkbox"
                              checked={!!selected}
                              onChange={() => toggleProduct(product.id)}
                              className="w-4 h-4 rounded border-zinc-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                            />
                          </TableCell>

                          {/* Ürün */}
                          <TableCell>
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 flex-shrink-0">
                                <ProductImage
                                  product={product}
                                  className="h-8 w-8 rounded-lg border border-zinc-200 bg-white object-cover"
                                  overlaySize="sm"
                                  fallback={
                                    <div className="flex h-full w-full items-center justify-center bg-zinc-50 text-zinc-300">
                                      <Package className="w-3.5 h-3.5" />
                                    </div>
                                  }
                                />
                              </div>
                              <span className="font-medium text-zinc-900 truncate" title={product.name}>
                                {product.name}
                              </span>
                            </div>
                          </TableCell>

                          {/* Barkod */}
                          <TableCell>
                            <span className="font-mono text-[11px] text-zinc-600 bg-zinc-100 px-1.5 py-0.5 rounded">
                              {product.barcode}
                            </span>
                          </TableCell>

                          {/* Kategori */}
                          <TableCell className="text-[12px] text-zinc-500">
                            {product.category || "-"}
                          </TableCell>

                          {/* Fiyat */}
                          <TableCell className="text-right font-medium text-zinc-800">
                            {formatCurrency(product.salePrice)}
                          </TableCell>

                          {/* İşlem */}
                          <TableCell className="text-center">
                            {selected ? (
                              <button
                                type="button"
                                onClick={() => toggleProduct(product.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-blue-50 text-blue-700 border border-blue-200 hover:bg-red-50 hover:text-red-700 hover:border-red-200 transition-colors"
                                title="Kaldır"
                              >
                                <Check className="w-3 h-3" />
                                {selected.quantity} Adet
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => toggleProduct(product.id)}
                                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-[11px] font-medium bg-white border border-zinc-200 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200 text-zinc-700 transition-colors"
                              >
                                <Plus className="w-3 h-3" />
                                Ekle
                              </button>
                            )}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Print Area: 3x7 Grid (21 labels per A4 page) */}
      <div className="print-only" ref={printRef}>
        {labelPages.map((pageLabels, pageIndex) => (
          <div key={pageIndex} className="print-page">
            {pageLabels.map((product, index) => (
              <div key={`${product.id}-${pageIndex}-${index}`} className="print-label">
                <div className="label-logo">
                  <img
                    src={brand.logo}
                    alt="Logo"
                    style={{ width: 'auto', height: '100%', objectFit: 'contain' }}
                  />
                </div>
                <div className="label-separator"></div>
                {product.barcode && (
                  <div className="label-barcode">
                    <Barcode
                      className="label-barcode-svg"
                      value={product.barcode}
                      renderer="svg"
                      width={1.5}
                      height={36}
                      displayValue={false}
                      margin={0}
                    />
                  </div>
                )}
                <div className="label-name">{product.customName?.trim() || product.name}</div>
              </div>
            ))}
          </div>
        ))}
      </div>

      {/* Print CSS */}
      <style jsx global>{`
        .barcode-print-root {
          --barcode-sheet-width: ${mm(BARCODE_SHEET.widthMm)};
          --barcode-sheet-height: ${mm(BARCODE_SHEET.heightMm)};
          --barcode-sheet-margin-top: ${mm(BARCODE_SHEET.marginTopMm)};
          --barcode-sheet-margin-right: ${mm(BARCODE_SHEET.marginRightMm)};
          --barcode-sheet-margin-bottom: ${mm(BARCODE_SHEET.marginBottomMm)};
          --barcode-sheet-margin-left: ${mm(BARCODE_SHEET.marginLeftMm)};
          --barcode-column-gap: ${mm(BARCODE_SHEET.columnGapMm)};
          --barcode-row-gap: ${mm(BARCODE_SHEET.rowGapMm)};
          --barcode-label-width: ${mm(LABEL_WIDTH_MM)};
          --barcode-label-height: ${mm(LABEL_HEIGHT_MM)};
          --barcode-artwork-width: ${mm(BARCODE_ARTWORK.widthMm)};
          --barcode-artwork-height: ${mm(BARCODE_ARTWORK.heightMm)};
        }

        @media print {
          @page {
            size: A4 portrait;
            margin: 0;
          }

          *,
          *::before,
          *::after {
            box-sizing: border-box !important;
          }

          html,
          body {
            width: 210mm !important;
            min-width: 210mm !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: visible !important;
            background: #fff !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }

          body * {
            visibility: hidden !important;
          }

          .print-only,
          .print-only * {
            visibility: visible !important;
          }

          img {
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }

          main,
          .barcode-print-root {
            width: 210mm !important;
            min-width: 210mm !important;
            height: auto !important;
            min-height: 0 !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: visible !important;
            background: #fff !important;
          }

          .print-only {
            display: block !important;
            position: static !important;
            inset: auto !important;
            width: var(--barcode-sheet-width) !important;
            height: auto !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: visible !important;
            transform: none !important;
            zoom: 1 !important;
          }

          header,
          nav,
          aside,
          .sidebar,
          [data-sidebar],
          .no-print {
            display: none !important;
          }

          .print-page {
            display: grid !important;
            grid-template-columns: repeat(${BARCODE_SHEET.columns}, var(--barcode-label-width));
            grid-template-rows: repeat(${BARCODE_SHEET.rows}, var(--barcode-label-height));
            column-gap: var(--barcode-column-gap);
            row-gap: var(--barcode-row-gap);
            width: var(--barcode-sheet-width) !important;
            height: var(--barcode-sheet-height) !important;
            min-width: var(--barcode-sheet-width) !important;
            min-height: var(--barcode-sheet-height) !important;
            max-width: var(--barcode-sheet-width) !important;
            max-height: var(--barcode-sheet-height) !important;
            margin: 0 !important;
            padding: var(--barcode-sheet-margin-top) var(--barcode-sheet-margin-right) var(--barcode-sheet-margin-bottom) var(--barcode-sheet-margin-left) !important;
            overflow: hidden !important;
            break-after: page;
            page-break-after: always;
            break-inside: avoid;
            page-break-inside: avoid;
            transform: none !important;
            zoom: 1 !important;
          }

          .print-page:last-child {
            break-after: auto;
            page-break-after: auto;
          }

          .print-label {
            width: var(--barcode-label-width) !important;
            height: var(--barcode-label-height) !important;
            min-width: var(--barcode-label-width) !important;
            min-height: var(--barcode-label-height) !important;
            max-width: var(--barcode-label-width) !important;
            max-height: var(--barcode-label-height) !important;
            padding: 1.8mm 2.5mm 1.6mm;
            display: flex;
            flex-direction: column;
            justify-content: center;
            align-items: center;
            text-align: center;
            page-break-inside: avoid;
            break-inside: avoid;
            overflow: hidden;
            background: #fff;
            transform: none !important;
            zoom: 1 !important;
          }

          .label-logo {
            width: 100%;
            height: 11mm;
            display: flex;
            align-items: center;
            justify-content: center;
            margin: 0 0 0.8mm;
            flex-shrink: 0;
            overflow: hidden;
          }

          .label-logo img {
            max-height: 100%;
            max-width: 100%;
            width: auto;
            height: 100%;
            object-fit: contain;
          }
          
          .label-separator {
            width: 80%;
            height: 0.2mm;
            background-color: #000;
            margin: 0 0 0.8mm;
            flex-shrink: 0;
          }

          .label-barcode {
            display: flex;
            align-items: center;
            justify-content: center;
            width: var(--barcode-artwork-width);
            height: var(--barcode-artwork-height);
            max-width: 100% !important;
            flex-shrink: 0;
            overflow: hidden;
            margin: 0 0 1mm;
          }

          .label-barcode-svg,
          .label-barcode svg {
            display: block !important;
            width: auto !important;
            height: var(--barcode-artwork-height) !important;
            max-width: var(--barcode-artwork-width) !important;
            max-height: var(--barcode-artwork-height) !important;
            overflow: visible !important;
            shape-rendering: crispEdges;
          }

          .label-name {
            width: 100%;
            height: 7.4mm;
            max-height: 7.4mm;
            min-height: 0;
            font-size: 8.5pt;
            font-weight: bold;
            line-height: 1.05;
            overflow: hidden;
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            flex-shrink: 0;
            overflow-wrap: anywhere;
            word-break: break-word;
          }
        }

        @media screen {
          .print-only {
            display: block;
            position: fixed;
            top: 0;
            left: -10000mm;
            width: var(--barcode-sheet-width);
            height: var(--barcode-sheet-height);
            overflow: hidden;
            visibility: hidden;
            pointer-events: none;
          }
        }
      `}</style>
    </div>
  )
}

export default function BarcodePrintPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center bg-[#F9FAFB] text-zinc-400">Yükleniyor...</div>}>
      <BarcodePrintContent />
    </Suspense>
  )
}
