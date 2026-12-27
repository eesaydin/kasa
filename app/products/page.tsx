"use client"

import React, { useState, useMemo, useEffect, Fragment } from "react"
import { createPortal } from "react-dom"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { useAppHeader } from "@/contexts/app-header-context"
import { Plus, Pencil, Trash2, Loader2, Package, Scissors, Printer, ArrowUpDown, ArrowUp, ArrowDown, Camera, Search, Settings, X, PackagePlus, Percent, Copy, Check, Tag, Globe } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useOnlineListingsDialog } from "@/contexts/online-listings-context"
import { useProductsContext } from "@/contexts/products-context"
import { useProductSearchRanking } from "@/contexts/product-search-ranking-context"
import { usePaginatedProducts } from "@/hooks/use-paginated-products"
import { deleteProduct } from "@/hooks/use-products"
import { useAuth } from "@/contexts/auth-context"
import { useToast } from "@/hooks/use-toast"
import { Product } from "@/types"
import { SplitProductModal } from "@/components/split-product-modal"
import { BarcodeScannerModal } from "@/components/barcode-scanner-modal"
import { DashboardPriceToolDialog } from "@/components/dashboard-tools"
import { ProductEditDialog } from "@/components/product-edit-dialog"
import { ProductPreview } from "@/components/image-preview"
import { ProductImage } from "@/components/product-image"
import { AddPurchaseModal } from "@/components/add-purchase-modal"
import { groupProductsByParent } from "@/lib/utils/product-grouping"
import { findBarcodeMatches, searchProductGroups } from "@/lib/search"
import { calculateProfitMargin, calculateMarkup } from "@/lib/utils"
import { formatCurrency } from "@/lib/utils/number-format"
import { Card } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuCheckboxItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

type StatusTab = "all" | "critical" | "out"

export default function ProductsPage() {
  const { setHeaderButtons } = useAppHeader()
  const { userProfile } = useAuth()
  const { manageListings } = useOnlineListingsDialog()
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [showSplitModal, setShowSplitModal] = useState(false)
  const [selectedProductForSplit, setSelectedProductForSplit] = useState<string | undefined>()
  const [showBarcodeScanner, setShowBarcodeScanner] = useState(false)
  const [showProductSelectionModal, setShowProductSelectionModal] = useState(false)
  const [matchingProducts, setMatchingProducts] = useState<Product[]>([])
  const [isPriceToolOpen, setIsPriceToolOpen] = useState(false)

  // Stok ekleme modal state
  const [showPurchaseModal, setShowPurchaseModal] = useState(false)
  const [preSelectedProductId, setPreSelectedProductId] = useState<string | undefined>(undefined)

  // Sorting state
  const [sortColumn, setSortColumn] = useState<string>("name")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc")

  // Search and filter state
  const [searchTerm, setSearchTerm] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<string>('all')
  const [activeTab, setActiveTab] = useState<StatusTab>("all")

  // Column visibility state
  const [visibleColumns, setVisibleColumns] = useState({
    category: false,
    cost: false,
    price: false,
    profitMargin: false,
    markup: false,
  })

  // Load column visibility from localStorage
  useEffect(() => {
    const saved = localStorage.getItem('products-visible-columns')
    if (saved) {
      try {
        setVisibleColumns(JSON.parse(saved))
      } catch (e) {
        // Ignore parse errors
      }
    }
  }, [])

  // Save column visibility to localStorage
  useEffect(() => {
    localStorage.setItem('products-visible-columns', JSON.stringify(visibleColumns))
  }, [visibleColumns])

  // Paginated products from Firestore (for browsing)
  const {
    products: paginatedProducts,
    loading: paginatedLoading,
    loadingMore,
    hasMore,
    refresh,
    loadMore,
  } = usePaginatedProducts(50)

  // All products from context (for search)
  const { products: allProducts, loading: contextLoading } = useProductsContext()
  const { salesRankByProductId } = useProductSearchRanking()


  const { toast } = useToast()
  const router = useRouter()

  const isAdmin = userProfile?.role === "admin"
  const isSearching = searchTerm.length > 0

  // Initial load and filter changes
  useEffect(() => {
    if (!isSearching) {
      refresh({
        category: categoryFilter,
        sortField: sortColumn,
        sortDirection: sortDirection,
      })
    }
  }, [categoryFilter, sortColumn, sortDirection, isSearching])

  // Determine which products to use
  const baseProducts = useMemo(() => {
    if (isSearching) {
      // When searching, use all products from context
      let result = allProducts
      if (categoryFilter !== 'all') {
        result = result.filter(p => p.category === categoryFilter)
      }
      return result
    }
    return paginatedProducts
  }, [isSearching, allProducts, paginatedProducts, categoryFilter])

  // Sort products (for search mode - paginated mode is already sorted by DB)
  const sortedProducts = useMemo(() => {
    if (!isSearching) return baseProducts

    if (!sortColumn) return baseProducts

    return [...baseProducts].sort((a, b) => {
      let aValue: any = a[sortColumn as keyof Product]
      let bValue: any = b[sortColumn as keyof Product]

      if (sortColumn === 'stockValue') {
        aValue = a.stock * a.averageCost
        bValue = b.stock * b.averageCost
      } else if (sortColumn === 'profitMargin') {
        aValue = calculateProfitMargin(a.salePrice, a.averageCost)
        bValue = calculateProfitMargin(b.salePrice, b.averageCost)
      } else if (sortColumn === 'markup') {
        aValue = calculateMarkup(a.salePrice, a.averageCost)
        bValue = calculateMarkup(b.salePrice, b.averageCost)
      } else if (sortColumn === 'cost') {
        aValue = a.averageCost
        bValue = b.averageCost
      } else if (sortColumn === 'price') {
        aValue = a.salePrice
        bValue = b.salePrice
      }

      if (typeof aValue === 'string' && typeof bValue === 'string') {
        return sortDirection === 'asc'
          ? aValue.localeCompare(bValue, 'tr')
          : bValue.localeCompare(aValue, 'tr')
      }

      if (aValue < bValue) return sortDirection === 'asc' ? -1 : 1
      if (aValue > bValue) return sortDirection === 'asc' ? 1 : -1
      return 0
    })
  }, [baseProducts, sortColumn, sortDirection, isSearching])

  // Apply tab filter
  const tabFilteredProducts = useMemo(() => {
    if (activeTab === "critical") {
      return sortedProducts.filter(p =>
        p.minStockLevel !== null && p.minStockLevel !== undefined && p.stock > 0 && p.stock <= p.minStockLevel
      )
    }
    if (activeTab === "out") {
      return sortedProducts.filter(p => p.stock <= 0)
    }
    return sortedProducts
  }, [sortedProducts, activeTab])

  // Group products - use allProducts for correct parent-child grouping
  const groupedProducts = useMemo(() => {
    if (isSearching) {
      // Search mode: group from tab-filtered products, then search
      const allGroups = groupProductsByParent(tabFilteredProducts)
      return searchProductGroups(allGroups, searchTerm, { salesRankByProductId })
    }

    // Paginated mode: build groups from ALL products in context to ensure
    // parent-child relationships are intact, then filter to show only
    // groups whose parent is in the paginated set
    const paginatedIds = new Set(paginatedProducts.map(p => p.id))

    // Apply category filter to all products for correct grouping
    let productsForGrouping = allProducts
    if (categoryFilter !== 'all') {
      productsForGrouping = productsForGrouping.filter(p => p.category === categoryFilter)
    }

    // Apply tab filter
    if (activeTab === "critical") {
      // For tab filtering, we need parent to match - but keep all children
      const criticalIds = new Set(
        productsForGrouping
          .filter(p => p.minStockLevel !== null && p.minStockLevel !== undefined && p.stock > 0 && p.stock <= p.minStockLevel)
          .map(p => p.id)
      )
      productsForGrouping = productsForGrouping.filter(p =>
        criticalIds.has(p.id) || (p.parentProductId && criticalIds.has(p.parentProductId))
      )
    } else if (activeTab === "out") {
      const outIds = new Set(
        productsForGrouping
          .filter(p => p.stock <= 0)
          .map(p => p.id)
      )
      productsForGrouping = productsForGrouping.filter(p =>
        outIds.has(p.id) || (p.parentProductId && outIds.has(p.parentProductId))
      )
    }

    const allGroups = groupProductsByParent(productsForGrouping)

    // Filter to only show groups whose parent/main product is in paginated set
    return allGroups.filter(group => paginatedIds.has(group.product.id))
  }, [isSearching, tabFilteredProducts, searchTerm, paginatedProducts, allProducts, categoryFilter, activeTab, salesRankByProductId])

  // Tab counts (use context products for accurate counts)
  const tabCounts = useMemo(() => {
    const source = allProducts
    let filtered = source
    if (categoryFilter !== 'all') {
      filtered = filtered.filter(p => p.category === categoryFilter)
    }

    return {
      all: filtered.length,
      critical: filtered.filter(p =>
        p.minStockLevel !== null && p.minStockLevel !== undefined && p.stock > 0 && p.stock <= p.minStockLevel
      ).length,
      out: filtered.filter(p => p.stock <= 0).length,
    }
  }, [allProducts, categoryFilter])

  // Extract unique categories
  const categories = useMemo(() => {
    const uniqueCategories = new Set(allProducts.map(p => p.category))
    return Array.from(uniqueCategories).sort((a, b) => a.localeCompare(b, 'tr'))
  }, [allProducts])

  // Header buttons
  useEffect(() => {
    setHeaderButtons([
      <div key="header-buttons" className="flex items-center gap-1.5 sm:gap-2">
        <Button
          onClick={() => {
            setEditingProduct(null)
            setIsAddDialogOpen(true)
          }}
          size="sm"
          className="h-8 sm:h-9 px-2 sm:px-3"
        >
          <Plus className="h-4 w-4 sm:mr-2" />
          <span className="hidden sm:inline">Yeni Ürün</span>
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            setPreSelectedProductId(undefined)
            setShowPurchaseModal(true)
          }}
          size="sm"
          className="h-8 sm:h-9 px-2 sm:px-3"
        >
          <PackagePlus className="h-4 w-4 sm:mr-2" />
          <span className="hidden sm:inline">Stok Ekle</span>
        </Button>
        <Button
          variant="outline"
          onClick={() => setIsPriceToolOpen(true)}
          size="sm"
          className="h-8 sm:h-9 px-2 sm:px-3"
        >
          <Percent className="h-4 w-4 sm:mr-2" />
          <span className="hidden sm:inline">Marj Motoru</span>
        </Button>
        <Button
          variant="outline"
          onClick={() => router.push("/barcode-print")}
          size="sm"
          className="h-8 sm:h-9 px-2 sm:px-3 hidden md:flex"
        >
          <Printer className="h-4 w-4 sm:mr-2" />
          <span className="hidden sm:inline">Barkod Yazdır</span>
        </Button>
        <Button
          variant="outline"
          onClick={() => router.push("/label-print")}
          size="sm"
          className="h-8 sm:h-9 px-2 sm:px-3 hidden md:flex"
        >
          <Tag className="h-4 w-4 sm:mr-2" />
          <span className="hidden sm:inline">Etiket Yazdır</span>
        </Button>
      </div>
    ])
    return () => setHeaderButtons([])
  }, [setHeaderButtons, router])

  // Handlers
  const handleProductBarcodeScanned = (barcode: string) => {
    const foundProducts = findBarcodeMatches(allProducts, barcode, { mode: "products", salesRankByProductId })

    if (foundProducts.length === 0) {
      toast({
        title: "Ürün Bulunamadı",
        description: "Bu barkoda sahip ürün bulunamadı.",
        variant: "destructive",
      })
      return
    }

    if (foundProducts.length === 1) {
      router.push(`/products/${foundProducts[0].id}`)
      setShowBarcodeScanner(false)
    } else {
      setMatchingProducts(foundProducts)
      setShowProductSelectionModal(true)
      setShowBarcodeScanner(false)
    }
  }

  const handleProductSelection = (product: Product) => {
    router.push(`/products/${product.id}`)
    setShowProductSelectionModal(false)
  }

  const handleSort = (column: string) => {
    if (sortColumn === column) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc")
    } else {
      setSortColumn(column)
      setSortDirection("asc")
    }
  }

  const handleOpenEditDialog = (product: Product) => {
    setEditingProduct(product)
    setIsAddDialogOpen(true)
  }

  const handleDelete = async (productId: string, productName: string) => {
    if (!confirm(`${productName} ürününü silmek istediğinize emin misiniz?`)) {
      return
    }

    try {
      await deleteProduct(productId, userProfile?.id || "unknown")
      toast({
        title: "Başarılı",
        description: "Ürün silindi (arşivlendi)",
      })
    } catch (error: any) {
      toast({
        title: "Hata",
        description: error.message || "Ürün silinemedi",
        variant: "destructive",
      })
    }
  }

  const handleOpenSplitModal = (productId: string) => {
    setSelectedProductForSplit(productId)
    setShowSplitModal(true)
  }

  const handleAddStock = (productId: string) => {
    setPreSelectedProductId(productId)
    setShowPurchaseModal(true)
  }

  const loading = isSearching ? contextLoading : paginatedLoading

  // Filtre ve arama temizle
  const hasActiveFilters = searchTerm || categoryFilter !== 'all'

  const clearFilters = () => {
    setSearchTerm('')
    setCategoryFilter('all')
  }

  // Total visible count
  const totalVisibleCount = groupedProducts.reduce((sum, g) => sum + 1 + g.children.length, 0)

  const tabs: { key: StatusTab; label: string; count: number }[] = [
    { key: "all", label: "Tümü", count: tabCounts.all },
    { key: "critical", label: "Stok Kritik", count: tabCounts.critical },
    { key: "out", label: "Stok Yok", count: tabCounts.out },
  ]

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-background p-6">
        <Card className="p-8 text-center">
          <p className="text-muted-foreground">Bu sayfaya erişim yetkiniz yok</p>
        </Card>
      </div>
    )
  }

  // Sort icon renderer
  const SortIcon = ({ column }: { column: string }) => {
    if (sortColumn === column) {
      return sortDirection === "asc"
        ? <ArrowUp className="ml-1 h-3 w-3" />
        : <ArrowDown className="ml-1 h-3 w-3" />
    }
    return <ArrowUpDown className="ml-1 h-3 w-3 opacity-40" />
  }

  return (
    <div className="min-h-screen bg-[#F9FAFB] text-zinc-900 font-sans">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">

        {/* Modals */}
        <ProductEditDialog
          open={isAddDialogOpen}
          onOpenChange={setIsAddDialogOpen}
          editingProduct={editingProduct}
        />

        <AddPurchaseModal
          open={showPurchaseModal}
          onOpenChange={setShowPurchaseModal}
          preSelectedProductId={preSelectedProductId}
        />

        {/* Page Header */}
        <div className="mb-6">
          <h1 className="text-[28px] sm:text-[32px] font-semibold text-zinc-900 tracking-tight leading-tight">
            Ürün Yönetimi
          </h1>
        </div>

        {/* Status Tabs */}
        <div className="flex items-center gap-0 border-b border-zinc-200 mb-0 overflow-x-auto">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`relative flex items-center gap-2 px-4 py-3 text-[13px] font-medium whitespace-nowrap transition-colors
                ${activeTab === tab.key ? "text-zinc-900" : "text-zinc-500 hover:text-zinc-700"}`}
            >
              {tab.key === "all" && (
                <span className={`flex items-center justify-center min-w-[28px] h-[22px] px-1.5 text-[12px] font-semibold rounded-md
                  ${activeTab === "all" ? "bg-blue-600 text-white" : "bg-zinc-100 text-zinc-600"}`}>
                  {tab.count}
                </span>
              )}
              {tab.label}
              {tab.key !== "all" && (
                <span className={`text-[12px] font-semibold ${activeTab === tab.key ? "text-zinc-900" : "text-zinc-400"}`}>
                  {tab.count}
                </span>
              )}
              {activeTab === tab.key && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-blue-600 rounded-full" />
              )}
            </button>
          ))}
        </div>

        {/* Table Container */}
        <div className="bg-white border border-zinc-200 border-t-0 rounded-b-xl overflow-hidden shadow-sm">

          {/* Filters Row */}
          <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-zinc-100">
            {/* Search */}
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Ürün adı veya barkod..."
                className="h-8 pl-8 pr-9 w-[200px] sm:w-[240px] text-[13px] bg-white border border-zinc-200 rounded-lg text-zinc-700 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all"
              />
              <button
                type="button"
                onClick={() => setShowBarcodeScanner(true)}
                className="absolute right-1 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-blue-600 transition-colors hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30"
                title="Barkod tara"
                aria-label="Barkod tara"
              >
                <Camera className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Spacer */}
            <div className="flex-1" />

            {/* Category Filter */}
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="h-8 w-auto min-w-[130px] text-[13px] bg-white border-zinc-200 rounded-lg shadow-none hover:border-zinc-300 focus:ring-blue-500/20 focus:border-blue-400">
                <SelectValue placeholder="Kategori" />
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

            {/* Column Visibility */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="h-8 px-2.5 text-[13px] bg-white border border-zinc-200 rounded-lg text-zinc-600 hover:border-zinc-300 hover:text-zinc-800 transition-colors flex items-center gap-1.5">
                  <Settings className="w-3.5 h-3.5" />
                  Sütunlar
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuLabel>Görünür Sütunlar</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuCheckboxItem
                  checked={visibleColumns.category}
                  onCheckedChange={(checked) =>
                    setVisibleColumns({ ...visibleColumns, category: checked })
                  }
                >
                  Kategori
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={visibleColumns.cost}
                  onCheckedChange={(checked) =>
                    setVisibleColumns({ ...visibleColumns, cost: checked })
                  }
                >
                  Alış Fiyatı
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={visibleColumns.price}
                  onCheckedChange={(checked) =>
                    setVisibleColumns({ ...visibleColumns, price: checked })
                  }
                >
                  Satış Fiyatı
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={visibleColumns.profitMargin}
                  onCheckedChange={(checked) =>
                    setVisibleColumns({ ...visibleColumns, profitMargin: checked })
                  }
                >
                  Kar Marjı %
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={visibleColumns.markup}
                  onCheckedChange={(checked) =>
                    setVisibleColumns({ ...visibleColumns, markup: checked })
                  }
                >
                  Markup/ROI %
                </DropdownMenuCheckboxItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Clear Filters */}
            {hasActiveFilters && (
              <button
                onClick={clearFilters}
                className="h-8 px-2.5 text-[13px] text-zinc-500 hover:text-zinc-700 bg-zinc-50 hover:bg-zinc-100 border border-zinc-200 rounded-lg transition-colors flex items-center gap-1.5"
              >
                <X className="w-3 h-3" />
                Temizle
              </button>
            )}
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            {loading ? (
              <div className="flex justify-center py-20">
                <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
              </div>
            ) : groupedProducts.length === 0 ? (
              <div className="text-center py-20">
                <Package className="w-10 h-10 mx-auto text-zinc-300 mb-3" />
                <p className="text-[14px] text-zinc-500">
                  {hasActiveFilters
                    ? 'Arama kriterlerinize uygun ürün bulunamadı'
                    : 'Henüz ürün eklenmemiş'}
                </p>
              </div>
            ) : (
              <table className="w-full">
                <thead>
                  <tr className="border-b border-zinc-100">
                    <th className="w-[56px] px-4 py-3"></th>
                    <th className="text-left px-0 py-3">
                      <button
                        onClick={() => handleSort("name")}
                        className="flex items-center text-[12px] font-medium text-zinc-500 uppercase tracking-wider hover:text-zinc-700 transition-colors"
                      >
                        Ürün Adı
                        <SortIcon column="name" />
                      </button>
                    </th>
                    {visibleColumns.category && (
                      <th className="text-left px-4 py-3 hidden sm:table-cell">
                        <button
                          onClick={() => handleSort("category")}
                          className="flex items-center text-[12px] font-medium text-zinc-500 uppercase tracking-wider hover:text-zinc-700 transition-colors"
                        >
                          Kategori
                          <SortIcon column="category" />
                        </button>
                      </th>
                    )}
                    <th className="text-right px-4 py-3">
                      <button
                        onClick={() => handleSort("stock")}
                        className="flex items-center justify-end text-[12px] font-medium text-zinc-500 uppercase tracking-wider hover:text-zinc-700 transition-colors ml-auto"
                      >
                        Stok
                        <SortIcon column="stock" />
                      </button>
                    </th>
                    {visibleColumns.cost && (
                      <th className="text-right px-4 py-3 hidden md:table-cell">
                        <button
                          onClick={() => handleSort("cost")}
                          className="flex items-center justify-end text-[12px] font-medium text-zinc-500 uppercase tracking-wider hover:text-zinc-700 transition-colors ml-auto"
                        >
                          Alış
                          <SortIcon column="cost" />
                        </button>
                      </th>
                    )}
                    {visibleColumns.price && (
                      <th className="text-right px-4 py-3 hidden md:table-cell">
                        <button
                          onClick={() => handleSort("price")}
                          className="flex items-center justify-end text-[12px] font-medium text-zinc-500 uppercase tracking-wider hover:text-zinc-700 transition-colors ml-auto"
                        >
                          Satış
                          <SortIcon column="price" />
                        </button>
                      </th>
                    )}
                    {visibleColumns.profitMargin && (
                      <th className="text-right px-4 py-3 hidden lg:table-cell">
                        <button
                          onClick={() => handleSort("profitMargin")}
                          className="flex items-center justify-end text-[12px] font-medium text-zinc-500 uppercase tracking-wider hover:text-zinc-700 transition-colors ml-auto"
                        >
                          Kar Marjı
                          <SortIcon column="profitMargin" />
                        </button>
                      </th>
                    )}
                    {visibleColumns.markup && (
                      <th className="text-right px-4 py-3 hidden lg:table-cell">
                        <button
                          onClick={() => handleSort("markup")}
                          className="flex items-center justify-end text-[12px] font-medium text-zinc-500 uppercase tracking-wider hover:text-zinc-700 transition-colors ml-auto"
                        >
                          Markup
                          <SortIcon column="markup" />
                        </button>
                      </th>
                    )}
                    <th className="w-[120px] px-4 py-3 text-right text-[12px] font-medium text-zinc-500 uppercase tracking-wider">
                      İşlemler
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {groupedProducts.map(({ product, children, isParent }) => (
                    <Fragment key={product.id}>
                      {/* Parent/Standalone Row */}
                      <ProductPreviewHover product={product}>
                        <tr
                          className={`border-b border-zinc-50 transition-colors group hover:bg-zinc-50/80 ${isParent ? "border-b-0" : ""}`}
                        >
                          <td className="px-4 py-3">
                            {product.imageUrl ? (
                              <img
                                src={product.imageUrl}
                                alt={product.name}
                                className="w-10 h-10 object-cover rounded-lg border border-zinc-200"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <div className="w-10 h-10 bg-zinc-100 rounded-lg border border-zinc-200 flex items-center justify-center">
                                <Package className="w-4 h-4 text-zinc-400" />
                              </div>
                            )}
                          </td>
                          <td className="px-0 py-3 max-w-[300px]">
                            <Link
                              href={`/products/${product.id}`}
                              className={`text-[14px] hover:underline cursor-pointer block truncate ${isParent ? 'font-semibold text-zinc-900' : 'font-medium text-zinc-900'}`}
                              title={product.name}
                            >
                              {product.name}
                            </Link>
                          </td>
                          {visibleColumns.category && (
                            <td className="px-4 py-3 hidden sm:table-cell">
                              <span className="text-[13px] text-zinc-600">{product.category}</span>
                            </td>
                          )}
                          <td className="px-4 py-3 text-right">
                            <span
                              className={`text-[14px] font-medium tabular-nums ${product.minStockLevel !== null && product.minStockLevel !== undefined && product.stock <= product.minStockLevel
                                ? product.stock <= 0
                                  ? "text-red-600"
                                  : "text-amber-600"
                                : "text-zinc-900"
                                }`}
                            >
                              {product.stock} {product.unit}
                            </span>
                          </td>
                          {visibleColumns.cost && (
                            <td className="px-4 py-3 text-right hidden md:table-cell">
                              <span className="text-[13px] text-zinc-700 tabular-nums">{formatCurrency(product.averageCost)}</span>
                            </td>
                          )}
                          {visibleColumns.price && (
                            <td className="px-4 py-3 text-right hidden md:table-cell">
                              <span className="text-[13px] font-medium text-zinc-900 tabular-nums">{formatCurrency(product.salePrice)}</span>
                            </td>
                          )}
                          {visibleColumns.profitMargin && (
                            <td className="px-4 py-3 text-right hidden lg:table-cell">
                              <span className="text-[13px] font-medium text-emerald-600 tabular-nums">
                                %{calculateProfitMargin(product.salePrice, product.averageCost).toFixed(1)}
                              </span>
                            </td>
                          )}
                          {visibleColumns.markup && (
                            <td className="px-4 py-3 text-right hidden lg:table-cell">
                              <span className="text-[13px] font-medium text-blue-600 tabular-nums">
                                %{calculateMarkup(product.salePrice, product.averageCost).toFixed(1)}
                              </span>
                            </td>
                          )}
                          <td className="px-4 py-3 text-right">
                            <div className="flex gap-1 justify-end">
                              <button
                                onClick={() => handleAddStock(product.id)}
                                className="h-7 w-7 inline-flex items-center justify-center rounded-md text-zinc-500 hover:text-emerald-600 hover:bg-emerald-50 transition-colors"
                                title="Stok Ekle"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => manageListings(product)}
                                className="h-7 w-7 inline-flex items-center justify-center rounded-md text-zinc-500 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                                title="Online Satış"
                              >
                                <Globe className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleOpenEditDialog(product)}
                                className="h-7 w-7 inline-flex items-center justify-center rounded-md text-zinc-500 hover:text-zinc-800 hover:bg-zinc-100 transition-colors"
                                title="Düzenle"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              {product.isSplittable === true && (
                                <button
                                  onClick={() => handleOpenSplitModal(product.id)}
                                  className="h-7 w-7 inline-flex items-center justify-center rounded-md text-zinc-500 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                                  title="Ürünü Böl"
                                >
                                  <Scissors className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                onClick={() => handleDelete(product.id, product.name)}
                                className="h-7 w-7 inline-flex items-center justify-center rounded-md text-zinc-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                                title="Sil"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      </ProductPreviewHover>

                      {/* Child Rows */}
                      {children.map((child) => (
                        <ProductPreviewHover key={child.id} product={child}>
                          <tr className="border-b border-zinc-50 bg-zinc-50/40 hover:bg-zinc-100/60 transition-colors">
                            <td className="px-4 py-2.5 relative">
                              <div className="relative translate-x-[32px]">
                                {/* L-shaped connection line */}
                                <div className="absolute -left-3 top-0 w-px h-1/2 bg-zinc-200"></div>
                                <div className="absolute -left-3 top-1/2 w-3 h-px bg-zinc-200"></div>
                                {child.imageUrl ? (
                                  <img
                                    src={child.imageUrl}
                                    alt={child.name}
                                    className="w-8 h-8 object-cover rounded border border-zinc-200"
                                    referrerPolicy="no-referrer"
                                  />
                                ) : (
                                  <div className="w-8 h-8 bg-white rounded border border-zinc-200 flex items-center justify-center">
                                    <Package className="w-3 h-3 text-zinc-400" />
                                  </div>
                                )}
                              </div>
                            </td>
                            <td className="px-0 py-2.5 max-w-[300px]">
                              <Link
                                href={`/products/${child.id}`}
                                className="text-[13px] text-zinc-700 hover:underline cursor-pointer block truncate ml-[24px]"
                                title={child.name}
                              >
                                {child.name}
                              </Link>
                            </td>
                            {visibleColumns.category && (
                              <td className="px-4 py-2.5 hidden sm:table-cell">
                                <span className="text-[12px] text-zinc-500">{child.category}</span>
                              </td>
                            )}
                            <td className="px-4 py-2.5 text-right">
                              <span
                                className={`text-[13px] tabular-nums ${child.minStockLevel !== null && child.minStockLevel !== undefined && child.stock <= child.minStockLevel
                                  ? child.stock <= 0
                                    ? "text-red-600 font-medium"
                                    : "text-amber-600 font-medium"
                                  : "text-zinc-700"
                                  }`}
                              >
                                {child.stock} {child.unit}
                              </span>
                            </td>
                            {visibleColumns.cost && (
                              <td className="px-4 py-2.5 text-right hidden md:table-cell">
                                <span className="text-[12px] text-zinc-600 tabular-nums">{formatCurrency(child.averageCost)}</span>
                              </td>
                            )}
                            {visibleColumns.price && (
                              <td className="px-4 py-2.5 text-right hidden md:table-cell">
                                <span className="text-[12px] text-zinc-600 tabular-nums">{formatCurrency(child.salePrice)}</span>
                              </td>
                            )}
                            {visibleColumns.profitMargin && (
                              <td className="px-4 py-2.5 text-right hidden lg:table-cell">
                                <span className="text-[12px] text-emerald-600 tabular-nums">
                                  %{calculateProfitMargin(child.salePrice, child.averageCost).toFixed(1)}
                                </span>
                              </td>
                            )}
                            {visibleColumns.markup && (
                              <td className="px-4 py-2.5 text-right hidden lg:table-cell">
                                <span className="text-[12px] text-blue-600 tabular-nums">
                                  %{calculateMarkup(child.salePrice, child.averageCost).toFixed(1)}
                                </span>
                              </td>
                            )}
                            <td className="px-4 py-2.5 text-right">
                              <div className="flex gap-1 justify-end">
                                <button
                                  onClick={() => handleAddStock(child.id)}
                                  className="h-6 w-6 inline-flex items-center justify-center rounded text-zinc-400 hover:text-emerald-600 hover:bg-emerald-50 transition-colors"
                                  title="Stok Ekle"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                                <button
                                  onClick={() => manageListings(child)}
                                  className="h-6 w-6 inline-flex items-center justify-center rounded text-zinc-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                                  title="Online Satış"
                                >
                                  <Globe className="w-3 h-3" />
                                </button>
                                <button
                                  onClick={() => handleOpenEditDialog(child)}
                                  className="h-6 w-6 inline-flex items-center justify-center rounded text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition-colors"
                                  title="Düzenle"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                  onClick={() => handleDelete(child.id, child.name)}
                                  className="h-6 w-6 inline-flex items-center justify-center rounded text-zinc-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                                  title="Sil"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        </ProductPreviewHover>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Footer */}
          {!loading && groupedProducts.length > 0 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-zinc-100">
              <span className="text-[13px] text-zinc-500">
                {totalVisibleCount} ürün gösteriliyor
                {isSearching && ` · Tüm ürünlerde aranıyor`}
              </span>
              <div className="flex items-center gap-2">
                {!isSearching && hasMore && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => loadMore({
                      category: categoryFilter,
                      sortField: sortColumn,
                      sortDirection: sortDirection,
                    })}
                    disabled={loadingMore}
                    className="h-8 text-[13px] font-medium bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-50 rounded-lg shadow-sm"
                  >
                    {loadingMore ? (
                      <>
                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                        Yükleniyor
                      </>
                    ) : (
                      "Daha Fazla"
                    )}
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Split Product Modal */}
      <SplitProductModal
        open={showSplitModal}
        onOpenChange={setShowSplitModal}
        preSelectedProductId={selectedProductForSplit}
      />

      <DashboardPriceToolDialog open={isPriceToolOpen} onOpenChange={setIsPriceToolOpen} />

      {/* Barcode Scanner Modal */}
      <BarcodeScannerModal
        open={showBarcodeScanner}
        onOpenChange={setShowBarcodeScanner}
        onScan={handleProductBarcodeScanned}
      />

      {/* Product Selection Modal */}
      {showProductSelectionModal && (
        <Dialog open={showProductSelectionModal} onOpenChange={setShowProductSelectionModal}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>Birden Fazla Ürün Bulundu</DialogTitle>
              <DialogDescription>
                Aynı barkoda sahip birden fazla ürün var. Lütfen birini seçin:
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2 max-h-[60vh] overflow-y-auto">
              {matchingProducts.map((product) => (
                <ProductPreview key={product.id} product={product}>
                  <button
                    onClick={() => handleProductSelection(product)}
                    className="w-full p-4 text-left border border-border rounded-lg hover:bg-muted/50 transition-colors"
                  >
                    <div className="flex items-center gap-4">
                      {product.imageUrl ? (
                        <img
                          src={product.imageUrl}
                          alt={product.name}
                          className="w-16 h-16 object-cover rounded border border-border"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-16 h-16 bg-muted rounded border border-border flex items-center justify-center">
                          <Package className="w-8 h-8 text-muted-foreground" />
                        </div>
                      )}
                      <div className="flex-1">
                        <h3 className="font-semibold text-foreground">{product.name}</h3>
                        <p className="text-sm text-muted-foreground">Kategori: {product.category}</p>
                        <p className="text-sm text-muted-foreground">
                          Stok: {product.stock} {product.unit} • Fiyat: ₺{product.salePrice.toFixed(2)}
                        </p>
                      </div>
                    </div>
                  </button>
                </ProductPreview>
              ))}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}

function ProductPreviewHover({
  product,
  children,
}: {
  product: Product
  children: React.ReactElement<React.HTMLAttributes<HTMLElement>>
}) {
  const [previewPosition, setPreviewPosition] = useState<{ top: number; left: number } | null>(null)
  const hoverTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const closeTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearHoverTimer = React.useCallback(() => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current)
      hoverTimerRef.current = null
    }
  }, [])

  const clearCloseTimer = React.useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }, [])

  const closePreview = React.useCallback(() => {
    clearHoverTimer()
    clearCloseTimer()
    setPreviewPosition(null)
  }, [clearHoverTimer, clearCloseTimer])

  const scheduleClosePreview = React.useCallback(() => {
    clearHoverTimer()
    clearCloseTimer()
    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = null
      setPreviewPosition(null)
    }, 140)
  }, [clearHoverTimer, clearCloseTimer])

  useEffect(() => {
    if (!previewPosition) return

    window.addEventListener("scroll", closePreview, true)
    window.addEventListener("resize", closePreview)

    return () => {
      window.removeEventListener("scroll", closePreview, true)
      window.removeEventListener("resize", closePreview)
    }
  }, [closePreview, previewPosition])

  useEffect(() => {
    return () => {
      clearHoverTimer()
      clearCloseTimer()
    }
  }, [clearHoverTimer, clearCloseTimer])

  const handleMouseEnter = (event: React.MouseEvent<HTMLElement>) => {
    const rowRect = event.currentTarget.getBoundingClientRect()

    clearHoverTimer()
    clearCloseTimer()
    hoverTimerRef.current = setTimeout(() => {
      setPreviewPosition(getCenteredPreviewPosition(rowRect))
    }, 1000)
  }

  const handleMouseLeave = () => {
    scheduleClosePreview()
  }

  return (
    <>
      {React.cloneElement(children, {
        onMouseEnter: handleMouseEnter,
        onMouseLeave: handleMouseLeave,
      })}
      {previewPosition &&
        createPortal(
          <div
            className="pointer-events-auto fixed z-[100] w-[min(540px,calc(100vw-32px))] overflow-hidden rounded-xl border border-zinc-200 bg-white text-zinc-900 shadow-xl shadow-zinc-950/10"
            style={{
              top: previewPosition.top,
              left: previewPosition.left,
            }}
            onMouseEnter={clearCloseTimer}
            onMouseLeave={scheduleClosePreview}
          >
            <ProductPreviewCard product={product} />
          </div>,
          document.body
        )}
    </>
  )
}

function getCenteredPreviewPosition(rowRect: DOMRect) {
  const previewWidth = Math.min(540, window.innerWidth - 32)
  const previewHeight = 380
  const viewportPadding = 16
  const headerPadding = 80
  const contentInset = document.querySelector('[data-slot="sidebar-inset"]')?.getBoundingClientRect()
  const minLeft = Math.max(viewportPadding, (contentInset?.left ?? 0) + viewportPadding)
  const maxLeft = Math.max(minLeft, window.innerWidth - previewWidth - viewportPadding)
  const minTop = headerPadding
  const maxTop = Math.max(minTop, window.innerHeight - previewHeight - viewportPadding)

  return {
    left: clamp(rowRect.left + rowRect.width / 2 - previewWidth / 2, minLeft, maxLeft),
    top: clamp(rowRect.top + rowRect.height / 2 - previewHeight / 2, minTop, maxTop),
  }
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

function ProductPreviewCard({ product }: { product: Product }) {
  const profitMargin = calculateProfitMargin(product.salePrice, product.averageCost)
  const stockValue = product.stock * product.averageCost
  const lowStock = product.minStockLevel !== null && product.minStockLevel !== undefined && product.stock <= product.minStockLevel

  return (
    <div className="bg-white font-sans">
      <div className="grid grid-cols-[minmax(170px,240px)_minmax(0,1fr)] items-stretch gap-3.5 border-b border-zinc-100 p-3.5">
        <ProductImage
          product={product}
          className="min-h-[220px] w-full shrink-0 rounded-xl border border-zinc-200 bg-zinc-100 sm:min-h-[240px]"
          overlaySize="lg"
          fallback={
            <div className="flex h-full w-full items-center justify-center">
              <Package className="h-12 w-12 text-zinc-300" />
            </div>
          }
        />

        <div className="flex min-w-0 flex-col self-stretch pt-0.5">
          <div className="min-w-0">
            <p className="truncate text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              {product.category || "Kategori yok"}
            </p>
            <p className="mt-1 line-clamp-2 break-words text-[16px] font-semibold leading-tight text-zinc-900">
              {product.name}
            </p>

            <div className="mt-3">
              <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Satış Fiyatı</p>
              <p className="mt-1 text-[26px] font-light leading-none text-zinc-900 tabular-nums">
                {formatCurrency(product.salePrice)}
              </p>
            </div>
          </div>

          <div className="mt-auto pt-4">
            <div className="grid grid-cols-2 overflow-hidden rounded-xl border-l border-t border-zinc-100">
              <ProductPreviewStat label="Stok" value={`${product.stock} ${product.unit}`} tone={lowStock || product.stock <= 0 ? "danger" : "default"} />
              <ProductPreviewStat label="Alış" value={formatCurrency(product.averageCost)} />
              <ProductPreviewStat label="Kar marjı" value={`%${profitMargin.toFixed(1)}`} tone={profitMargin < 0 ? "danger" : "success"} />
              <ProductPreviewStat label="Stok değeri" value={formatCurrency(stockValue)} />
            </div>
          </div>
        </div>
      </div>

      <div className="bg-zinc-50/60 p-3 text-[12px] text-zinc-500">
        <ProductPreviewBarcode barcode={product.barcode} />
      </div>
    </div>
  )
}

function ProductPreviewStat({
  label,
  value,
  strong = false,
  tone = "default",
}: {
  label: string
  value: string
  strong?: boolean
  tone?: "default" | "success" | "danger"
}) {
  const toneClass =
    tone === "success"
      ? "text-emerald-600"
      : tone === "danger"
        ? "text-red-600"
        : "text-zinc-900"

  return (
    <div className="min-w-0 border-r border-b border-zinc-100 px-3 py-2.5">
      <p className="truncate text-[10px] font-medium uppercase tracking-wider text-zinc-500">{label}</p>
      <p className={`mt-1 truncate text-[13px] tabular-nums ${strong ? "font-semibold" : "font-medium"} ${toneClass}`}>
        {value}
      </p>
    </div>
  )
}

function ProductPreviewBarcode({ barcode }: { barcode: string | null }) {
  const [copied, setCopied] = useState(false)
  const copiedTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) {
        clearTimeout(copiedTimerRef.current)
      }
    }
  }, [])

  const copyBarcode = async () => {
    if (!barcode) return

    const copiedSuccessfully = await copyTextToClipboard(barcode)
    if (!copiedSuccessfully) return

    setCopied(true)

    if (copiedTimerRef.current) {
      clearTimeout(copiedTimerRef.current)
    }

    copiedTimerRef.current = setTimeout(() => {
      setCopied(false)
      copiedTimerRef.current = null
    }, 1200)
  }

  return (
    <div className="flex min-h-8 items-center justify-between gap-3">
      <span className="font-medium uppercase tracking-wider text-zinc-500">Barkod</span>
      {barcode ? (
        <button
          type="button"
          onClick={copyBarcode}
          className="group flex min-w-0 max-w-[70%] items-center gap-2 rounded-md px-2 py-1 text-right font-mono text-[12px] font-medium text-zinc-800 transition-colors hover:bg-white hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30"
          title="Barkodu kopyala"
          aria-label="Barkodu kopyala"
        >
          <span className="truncate">{barcode}</span>
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-white text-zinc-400 opacity-0 shadow-sm ring-1 ring-zinc-200 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
            {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
          </span>
        </button>
      ) : (
        <span className="font-medium text-zinc-500">Yok</span>
      )}
    </div>
  )
}

async function copyTextToClipboard(text: string) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // Fall back to textarea copy below.
    }
  }

  const textarea = document.createElement("textarea")
  textarea.value = text
  textarea.setAttribute("readonly", "")
  textarea.style.position = "fixed"
  textarea.style.opacity = "0"
  document.body.appendChild(textarea)
  textarea.select()

  try {
    return document.execCommand("copy")
  } finally {
    document.body.removeChild(textarea)
  }
}
