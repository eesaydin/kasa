"use client"

import { useState, useEffect, useRef, useCallback, useMemo } from "react"
import { useSearchParams } from "next/navigation"
import { Search, Plus, Minus, Loader2, Globe, Camera, DollarSign, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { useProductsContext } from "@/contexts/products-context"
import { useCustomersContext } from "@/contexts/customers-context"
import { useProductSearchRanking } from "@/contexts/product-search-ranking-context"
import { createSale, createInternetSale } from "@/hooks/use-sales"
import { addCustomerPayment } from "@/hooks/use-customers"
import { useAuth } from "@/contexts/auth-context"
import { useOnlineOrders } from "@/contexts/online-orders-context"
import { useToast } from "@/hooks/use-toast"
import { Product, SaleChannel } from "@/types"
import { InternetSaleModal } from "@/components/internet-sale-modal"
import { BarcodeScannerModal, type BarcodeScanFeedback } from "@/components/barcode-scanner-modal"
import { PaymentModal } from "@/components/payment-modal"
import { StockDepletionModal } from "@/components/stock-depletion-modal"
import { ProductImage } from "@/components/product-image"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { OfflineIndicator } from "@/components/offline-indicator"
import { useOnlineStatus } from "@/hooks/use-online-status"
import { findBarcodeMatches, findBestProductMatch, searchProducts } from "@/lib/search"
import { formatCurrency } from "@/lib/utils/number-format"

interface CartItem {
  productId: string
  productName: string
  imageUrl: string | null
  unitPrice: number
  unitCost: number
  quantity: number
  stock: number // Mevcut stok
}

function getNewlyDepletedProductNames(cart: CartItem[], products: Product[]) {
  return cart.flatMap((item) => {
    const currentProduct = products.find((product) => product.id === item.productId)
    const stockBeforeSale = currentProduct?.stock ?? item.stock

    return stockBeforeSale > 0 && stockBeforeSale - item.quantity <= 0
      ? [currentProduct?.name ?? item.productName]
      : []
  })
}

interface POSScreenProps { }

export default function POSScreen({ }: POSScreenProps) {
  const [cart, setCart] = useState<CartItem[]>([])
  const [searchQuery, setSearchQuery] = useState("")
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null)
  const [isProcessing, setIsProcessing] = useState(false)
  const [showProductSelectionModal, setShowProductSelectionModal] = useState(false)
  const [matchingProducts, setMatchingProducts] = useState<Product[]>([])
  const [discount, setDiscount] = useState(0)
  const [showInternetSaleModal, setShowInternetSaleModal] = useState(false)
  const [internetSaleModalKey, setInternetSaleModalKey] = useState(0)
  const [showBarcodeScanner, setShowBarcodeScanner] = useState(false)
  const [showPaymentModal, setShowPaymentModal] = useState(false)
  const [showDepletionModal, setShowDepletionModal] = useState(false)
  const [depletedProducts, setDepletedProducts] = useState<string[]>([])
  const [pendingSelectionQuantity, setPendingSelectionQuantity] = useState(1)

  const searchInputRef = useRef<HTMLInputElement>(null)

  // Barkod okuyucu için ayrı buffer sistemi
  const barcodeBuffer = useRef<string>("")
  const lastKeyTime = useRef<number>(0)
  const barcodeTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const processedInitialBarcodeRef = useRef<string | null>(null)

  const { products, loading: productsLoading } = useProductsContext()
  const { customers, loading: customersLoading } = useCustomersContext()
  const { salesRankByProductId } = useProductSearchRanking()
  const { user } = useAuth()
  const { modalOpen: onlineOrderModalOpen } = useOnlineOrders()
  const { toast } = useToast()

  const { isOnline } = useOnlineStatus()
  const searchParams = useSearchParams()

  const sortedProducts = useMemo(
    () => searchProducts(products, searchQuery, { mode: "pos", salesRankByProductId }),
    [products, searchQuery, salesRankByProductId]
  )

  // Add to cart function (defined early for use in effects)
  const addToCart = useCallback((product: Product, quantity = 1) => {
    const requestedQuantity = Number.isFinite(quantity) ? Math.floor(quantity) : 1
    const quantityToAdd = Math.max(1, requestedQuantity)
    const cartItem = cart.find((c) => c.productId === product.id)
    const currentCartQuantity = cartItem?.quantity || 0

    if (currentCartQuantity + quantityToAdd > product.stock) {
      toast({
        title: "Yetersiz Stok",
        description: `${product.name} için yeterli stok yok. Stok: ${product.stock}, sepette: ${currentCartQuantity}`,
        variant: "destructive",
      })
      return false
    }

    setCart((currentCart) => {
      const existing = currentCart.find((c) => c.productId === product.id)
      if (existing) {
        return currentCart.map((c) =>
          c.productId === product.id ? { ...c, quantity: c.quantity + quantityToAdd } : c
        )
      }

      return [
        ...currentCart,
        {
          productId: product.id,
          productName: product.name,
          imageUrl: product.imageUrl,
          unitPrice: product.salePrice,
          unitCost: product.averageCost,
          quantity: quantityToAdd,
          stock: product.stock,
        },
      ]
    })

    return true
  }, [cart, toast])

  // Handle barcode scanned (defined early for use in effects)
  const handleBarcodeScanned = useCallback((
    barcode: string,
    quantity = 1,
    options: { showToast?: boolean } = {}
  ): BarcodeScanFeedback | void => {
    const scannedBarcode = barcode.trim()
    const requestedQuantity = Number.isFinite(quantity) ? Math.floor(quantity) : 1
    const quantityToAdd = Math.max(1, requestedQuantity)
    const showToast = options.showToast ?? true

    // Barkod okundu, search query'ye yaz
    setSearchQuery(scannedBarcode)

    const matches = findBarcodeMatches(products, scannedBarcode, { mode: "pos", salesRankByProductId })

    if (matches.length === 0) {
      if (showToast) {
        toast({
          title: "Ürün Bulunamadı",
          description: "Bu barkodla eşleşen ürün bulunamadı",
          variant: "destructive",
        })
      }
      return {
        status: "error",
        title: "Ürün bulunamadı",
        description: scannedBarcode,
      }
    } else if (matches.length === 1) {
      // Tek eşleşme - direkt ekle
      const product = matches[0]
      const added = addToCart(product, quantityToAdd)

      if (!added) {
        return {
          status: "error",
          title: "Yetersiz stok",
          description: `${product.name} | Stok: ${product.stock}`,
        }
      }

      if (showToast) {
        toast({
          title: "Ürün Eklendi",
          description: `${quantityToAdd} adet ${product.name} sepete eklendi`,
        })
      }

      return {
        status: "success",
        title: "Ürün eklendi",
        description: `${quantityToAdd} x ${product.name}`,
      }
    } else {
      // Birden fazla eşleşme - seçim modal'ı aç
      setPendingSelectionQuantity(quantityToAdd)
      setMatchingProducts(matches)
      setShowProductSelectionModal(true)
      if (!showToast) {
        setShowBarcodeScanner(false)
      }
      return {
        status: "warning",
        title: "Seçim gerekiyor",
        description: "Aynı barkoda sahip birden fazla ürün var",
      }
    }
  }, [products, toast, addToCart, salesRankByProductId])

  // Check for pending barcode from global scanner on mount
  useEffect(() => {
    // Check for query param first (new tab behavior)
    const urlBarcode = searchParams.get("barcode")
    const pendingBarcode = sessionStorage.getItem("pendingBarcode")

    if (urlBarcode && products.length > 0 && processedInitialBarcodeRef.current !== `url:${urlBarcode}`) {
      processedInitialBarcodeRef.current = `url:${urlBarcode}`
      handleBarcodeScanned(urlBarcode)
      window.history.replaceState(null, "", "/pos")
    } else if (pendingBarcode && products.length > 0 && processedInitialBarcodeRef.current !== `pending:${pendingBarcode}`) {
      processedInitialBarcodeRef.current = `pending:${pendingBarcode}`
      // Check storage as fallback (legacy behavior)
      // Clear from storage immediately
      sessionStorage.removeItem("pendingBarcode")

      // Process the barcode
      handleBarcodeScanned(pendingBarcode)
    }
  }, [products, handleBarcodeScanned, searchParams]) // Run when products are loaded

  // Barkod okuyucu - ayrı buffer sistemi (input fokusundan bağımsız)
  useEffect(() => {
    const handleBarcodeKeyDown = (e: KeyboardEvent) => {
      const currentTime = Date.now()
      const timeSinceLastKey = currentTime - lastKeyTime.current

      // Modal açıkken barkod dinlemeyi durdur
      if (showProductSelectionModal || showPaymentModal || showInternetSaleModal || showBarcodeScanner || onlineOrderModalOpen) {
        return
      }

      // Enter tuşuna basıldığında
      if (e.key === "Enter") {
        const isSearchInputFocused = document.activeElement === searchInputRef.current
        const bufferedBarcode = barcodeBuffer.current.trim()
        const searchInputValue = searchInputRef.current?.value?.trim() || ""
        const shouldUseBufferedBarcode =
          bufferedBarcode.length >= 3 &&
          (!isSearchInputFocused || searchInputValue !== bufferedBarcode)

        if (shouldUseBufferedBarcode) {
          // Hızlı gelen barkod dizisini kullan; input odaklı olsa bile eski arama metniyle birleştirme.
          e.preventDefault()
          e.stopPropagation()

          barcodeBuffer.current = ""

          if (barcodeTimeoutRef.current) {
            clearTimeout(barcodeTimeoutRef.current)
            barcodeTimeoutRef.current = null
          }

          // Barkodu işle
          handleBarcodeScanned(bufferedBarcode)
          return
        }

        barcodeBuffer.current = ""
        if (barcodeTimeoutRef.current) {
          clearTimeout(barcodeTimeoutRef.current)
          barcodeTimeoutRef.current = null
        }

        // Normal Enter - input'taki değeri kullan (manuel arama)
        const currentSearchQuery = isSearchInputFocused
          ? searchInputRef.current?.value || searchQuery
          : searchQuery

        if (currentSearchQuery) {
          e.preventDefault()
          const query = currentSearchQuery.trim()

          const matches = findBarcodeMatches(products, query, { mode: "pos", salesRankByProductId })

          if (matches.length === 0) {
            const bestMatch = findBestProductMatch(products, query, { mode: "pos", salesRankByProductId })
            if (bestMatch) {
              addToCart(bestMatch.item)
              setSearchQuery("")
            } else {
              toast({
                title: "Ürün Bulunamadı",
                description: "Bu barkod veya isimle eşleşen ürün bulunamadı",
                variant: "destructive",
              })
            }
          } else if (matches.length === 1) {
            // Tek eşleşme - direkt ekle
            addToCart(matches[0])
            setSearchQuery(query)
          } else {
            // Birden fazla eşleşme - seçim modal'ı aç
            setMatchingProducts(matches)
            setShowProductSelectionModal(true)
          }
        }
        return
      }

      // 100ms'den fazla geçtiyse buffer sıfırla (insan yazımı)
      if (timeSinceLastKey > 100 && barcodeBuffer.current.length > 0) {
        barcodeBuffer.current = ""
      }

      // Yazdırılabilir karakterleri buffer'a ekle
      if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        barcodeBuffer.current += e.key
        lastKeyTime.current = currentTime

        // 200ms sonra buffer'ı temizle (Enter gelmezse)
        if (barcodeTimeoutRef.current) {
          clearTimeout(barcodeTimeoutRef.current)
        }
        barcodeTimeoutRef.current = setTimeout(() => {
          barcodeBuffer.current = ""
          barcodeTimeoutRef.current = null
        }, 200)
      }
    }

    // Capture phase'de dinle (önce yakala)
    window.addEventListener("keydown", handleBarcodeKeyDown, true)
    return () => {
      window.removeEventListener("keydown", handleBarcodeKeyDown, true)
      if (barcodeTimeoutRef.current) {
        clearTimeout(barcodeTimeoutRef.current)
      }
    }
  }, [searchQuery, products, handleBarcodeScanned, addToCart, toast, showProductSelectionModal, showPaymentModal, showInternetSaleModal, showBarcodeScanner, onlineOrderModalOpen, salesRankByProductId])

  // Keyboard Shortcuts (F1-F4, ESC)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Online sipariş onaylanırken kısayollar arkadaki sepeti etkilemesin
      if (onlineOrderModalOpen) return

      // Don't trigger shortcuts if user is typing in an input (except search input)
      const target = e.target as HTMLElement
      if (
        target.tagName === "INPUT" &&
        target !== searchInputRef.current
      ) {
        return
      }

      // Allow PaymentModal to handle its own F-keys
      if (showPaymentModal && ["F2", "F3", "F4"].includes(e.key)) {
        return
      }

      // F1: Open payment modal
      if (e.key === "F1") {
        e.preventDefault()
        if (!isProcessing && cart.length > 0) {
          setShowPaymentModal(true)
        }
      }

      // F2: Cash payment (works when modal is closed)
      if (e.key === "F2") {
        e.preventDefault()
        if (!isProcessing && cart.length > 0 && !showPaymentModal) {
          handlePayment("cash")
        }
      }

      // F3: Card payment (works when modal is closed)
      if (e.key === "F3") {
        e.preventDefault()
        if (!isProcessing && cart.length > 0 && !showPaymentModal) {
          handlePayment("card")
        }
      }

      // F4: Credit sale (works when modal is closed)
      if (e.key === "F4") {
        e.preventDefault()
        if (!isProcessing && cart.length > 0 && !showPaymentModal) {
          if (selectedCustomerId) {
            handlePayment("credit")
          } else {
            toast({
              title: "Müşteri Seçilmedi",
              description: "Veresiye satış için önce ödeme modalını açıp (F1) müşteri seçin",
              variant: "destructive",
            })
          }
        }
      }

      // ESC: Clear cart with confirmation
      if (e.key === "Escape") {
        e.preventDefault()
        clearCartWithConfirmation()
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [onlineOrderModalOpen, cart, isProcessing, selectedCustomerId, showPaymentModal])

  const updateQuantity = (productId: string, quantity: number) => {
    if (quantity <= 0) {
      setCart(cart.filter((c) => c.productId !== productId))
    } else {
      const item = cart.find((c) => c.productId === productId)
      if (item && quantity > item.stock) {
        toast({
          title: "Yetersiz Stok",
          description: `Maksimum ${item.stock} adet eklenebilir`,
          variant: "destructive",
        })
        return
      }
      setCart(cart.map((c) => (c.productId === productId ? { ...c, quantity } : c)))
    }
  }

  const handleProductSelection = (selectedProduct: Product) => {
    const added = addToCart(selectedProduct, pendingSelectionQuantity)
    if (added) {
      toast({
        title: "Ürün Eklendi",
        description: `${pendingSelectionQuantity} adet ${selectedProduct.name} sepete eklendi`,
      })
    }
    setShowProductSelectionModal(false)
    setMatchingProducts([])
    setPendingSelectionQuantity(1)
    setSearchQuery("")
  }

  const clearCart = () => {
    setCart([])
    setSelectedCustomerId(null)
    setSearchQuery("")
    setDiscount(0)
  }

  const clearCartWithConfirmation = () => {
    if (cart.length === 0) return

    if (window.confirm("Sepetteki tüm ürünler silinecek. Emin misiniz?")) {
      clearCart()
      toast({
        title: "Sepet Temizlendi",
        description: "Tüm ürünler sepetten kaldırıldı",
      })
    }
  }

  const openInternetSaleModal = () => {
    if (isProcessing || cart.length === 0) return

    setInternetSaleModalKey((currentKey) => currentKey + 1)
    setShowInternetSaleModal(true)
  }

  const handlePayment = async (paymentType: "cash" | "card" | "credit", receivedAmount?: number) => {

    if (cart.length === 0) {
      toast({
        title: "Hata",
        description: "Sepet boş",
        variant: "destructive",
      })
      return
    }

    if (paymentType === "credit" && !selectedCustomerId) {
      toast({
        title: "Hata",
        description: "Veresiye satış için müşteri seçmelisiniz",
        variant: "destructive",
      })
      return
    }

    if (!user) {
      toast({
        title: "Hata",
        description: "Kullanıcı bilgisi bulunamadı",
        variant: "destructive",
      })
      return
    }

    setIsProcessing(true)

    try {
      // Take the stock snapshot before the async sale write. The products listener can
      // update while the write is awaited, which would otherwise make us subtract twice.
      const newlyDepleted = getNewlyDepletedProductNames(cart, products)
      const saleItems = cart.map((item) => ({
        productId: item.productId,
        productName: item.productName,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        unitCost: item.unitCost,
        subtotal: item.unitPrice * item.quantity,
      }))
      const currentStockByProduct = Object.fromEntries(products.map((product) => [product.id, product.stock]))

      // Check if this is a partial payment (split payment)
      // Conditions:
      // Customer is selected
      // ReceivedAmount is provided
      // ReceivedAmount is less than total
      // Payment type is NOT credit (because full credit is just credit sale)
      const subtotal = cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
      const total = Math.max(0, subtotal - discount)

      const isPartialPayment =
        selectedCustomerId &&
        receivedAmount !== undefined &&
        receivedAmount < total &&
        paymentType !== "credit"

      // Get customer name for credit sales
      const selectedCustomer = selectedCustomerId
        ? customers.find(c => c.id === selectedCustomerId)
        : null
      const customerNameForSale = selectedCustomer?.name || null

      // OFFLINE MODE: Don't await, just fire and close immediately
      if (!isOnline) {
        if (isPartialPayment && selectedCustomerId && receivedAmount !== undefined) {
          // Fire and forget for offline
          createSale(saleItems, "credit", selectedCustomerId, user.uid, discount, customerNameForSale, { allowOffline: true, currentStockByProduct })
          const method = paymentType
          const desc = method === "cash" ? "Kısmi Nakit Ödeme" : "Kısmi Kart Ödeme"
          addCustomerPayment(selectedCustomerId, receivedAmount, method, user.uid, undefined, desc)
        } else {
          createSale(saleItems, paymentType, selectedCustomerId, user.uid, discount, customerNameForSale, { allowOffline: true, currentStockByProduct })
        }

        // Immediately show success and close
        toast({
          title: "Satış Kaydedildi (Çevrimdışı)",
          description: `İnternet bağlantısı geldiğinde otomatik senkronize edilecek. Toplam: ₺${total.toFixed(2)}`,
        })

        clearCart()
        setShowPaymentModal(false)
        if (newlyDepleted.length > 0) {
          setDepletedProducts(newlyDepleted)
          setShowDepletionModal(true)
        }
        setIsProcessing(false)
        return
      }

      // ONLINE MODE: Normal await flow
      if (isPartialPayment && selectedCustomerId && receivedAmount !== undefined) {
        // PARTIAL PAYMENT FLOW
        // Create Sale as CREDIT (Full amount debt)
        const newSaleId = await createSale(saleItems, "credit", selectedCustomerId, user.uid, discount, customerNameForSale)

        // Create Payment Record linked to this sale
        const method = paymentType
        const desc = method === "cash" ? "Kısmi Nakit Ödeme" : "Kısmi Kart Ödeme"
        await addCustomerPayment(selectedCustomerId, receivedAmount, method, user.uid, newSaleId, desc)

        toast({
          title: "Parçalı Ödeme Başarılı",
          description: `Satış veresiye olarak kaydedildi ve ₺${formatCurrency(receivedAmount)} tahsilat düşüldü.`,
        })

      } else {
        // NORMAL FLOW
        await createSale(saleItems, paymentType, selectedCustomerId, user.uid, discount, customerNameForSale)

        toast({
          title: "Satış Başarılı",
          description: `${cart.length} ürün satıldı. Toplam: ₺${total.toFixed(2)}`,
        })
      }

      if (newlyDepleted.length > 0) {
        setDepletedProducts(newlyDepleted)
        setShowDepletionModal(true)
      }

      clearCart()
      setShowPaymentModal(false)
    } catch (error: any) {
      console.error("Satış hatası:", error)
      toast({
        title: "Satış Hatası",
        description: error.message || "Satış kaydedilemedi",
        variant: "destructive",
      })
    } finally {
      setIsProcessing(false)
    }
  }

  const handleInternetSale = async (channel: SaleChannel, channelNote: string | null, customPrice: number) => {
    if (!user) {
      throw new Error("Kullanıcı bilgisi bulunamadı")
    }

    setIsProcessing(true)

    try {
      const newlyDepleted = getNewlyDepletedProductNames(cart, products)
      const saleItems = cart.map((item) => ({
        productId: item.productId,
        productName: item.productName,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        unitCost: item.unitCost,
        subtotal: item.unitPrice * item.quantity,
      }))
      const currentStockByProduct = Object.fromEntries(products.map((product) => [product.id, product.stock]))

      const channelName = channel === "getir" ? "Getir" : channel === "trendyol" ? "Trendyol" : channel === "yemeksepeti" ? "Yemeksepeti" : channelNote || "Diğer"

      // OFFLINE MODE: Fire and forget
      if (!isOnline) {
        createInternetSale(saleItems, customPrice, channel, channelNote, user.uid, {
          allowOffline: true,
          currentStockByProduct,
        })

        toast({
          title: "İnternet Satışı Kaydedildi (Çevrimdışı)",
          description: `${channelName} - İnternet bağlantısı geldiğinde senkronize edilecek.`,
        })

        clearCart()
        setShowInternetSaleModal(false)
        if (newlyDepleted.length > 0) {
          setDepletedProducts(newlyDepleted)
          setShowDepletionModal(true)
        }
        setIsProcessing(false)
        return
      }

      // ONLINE MODE: Normal await flow
      await createInternetSale(saleItems, customPrice, channel, channelNote, user.uid)

      toast({
        title: "İnternet Satışı Başarılı",
        description: `${channelName} - ${cart.length} ürün, ₺${customPrice.toFixed(2)}`,
      })

      clearCart()
      setShowInternetSaleModal(false)
      if (newlyDepleted.length > 0) {
        setDepletedProducts(newlyDepleted)
        setShowDepletionModal(true)
      }
    } catch (error: any) {
      console.error("İnternet satış hatası:", error)
      toast({
        title: "Hata",
        description: error.message || "Satış kaydedilemedi",
        variant: "destructive",
      })
      throw error
    } finally {
      setIsProcessing(false)
    }
  }

  const subtotal = cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
  const total = Math.max(0, subtotal - discount)

  return (
    <div className="min-h-screen bg-background p-4 lg:p-6 2xl:p-8">
      {/* Offline/Online Status Indicator */}
      <OfflineIndicator showWhenOnline={false} position="top" />

      <div className="max-w-full mx-auto">

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_400px] xl:grid-cols-[1fr_450px] 2xl:grid-cols-[1fr_500px] gap-4 sm:gap-6">
          {/* Left Column - Search & Products */}
          <div className="space-y-4 sm:space-y-6 order-2 lg:order-1">
            {/* Search Bar */}
            <div className="relative">
              <Search className="absolute left-3 top-3 w-5 h-5 text-muted-foreground" />
              <Input
                ref={searchInputRef}
                placeholder="Barkod veya ürün ara..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onClick={() => {
                  if (cart.length > 0) {
                    setSearchQuery("")
                  }
                }}
                className="pl-10 pr-14 h-11 sm:h-12 bg-card border-border text-foreground placeholder:text-muted-foreground text-base"
                autoFocus
              />
              <Button
                variant="ghost"
                size="icon"
                className="absolute right-1 top-1 h-10 w-10"
                onClick={() => setShowBarcodeScanner(true)}
              >
                <Camera className="w-5 h-5 text-primary" />
              </Button>
            </div>

            {/* Products Grid */}
            <div>
              <h2 className="text-base sm:text-lg font-semibold text-foreground mb-3 sm:mb-4">
                Ürünler {productsLoading && <Loader2 className="inline w-4 h-4 animate-spin ml-2" />}
              </h2>

              {productsLoading ? (
                <div className="flex justify-center p-8">
                  <Loader2 className="w-8 h-8 animate-spin" />
                </div>
              ) : sortedProducts.length === 0 ? (
                <Card className="p-8 text-center">
                  <p className="text-muted-foreground">
                    {searchQuery ? "Ürün bulunamadı" : "Henüz ürün eklenmemiş"}
                  </p>
                  <p className="text-sm text-muted-foreground mt-2">
                    Admin panelinden ürün ekleyebilirsiniz
                  </p>
                </Card>
              ) : (
                <TooltipProvider>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-4 gap-2 sm:gap-3 md:gap-4">
                    {sortedProducts.slice(0, 24).map((product) => (
                      <Tooltip key={product.id} delayDuration={300}>
                        <TooltipTrigger asChild>
                          <button
                            onClick={() => addToCart(product)}
                            disabled={product.stock === 0}
                            className="group p-2 sm:p-3 md:p-4 bg-card border border-border rounded-lg sm:rounded-xl hover:border-primary hover:shadow-md transition-all text-left disabled:opacity-50 disabled:cursor-not-allowed active:scale-95 flex flex-col touch-manipulation"
                          >
                            {product.imageUrl ? (
                              <ProductImage
                                product={product}
                                className="mb-2 aspect-square w-full rounded-md bg-muted sm:mb-3 sm:rounded-lg"
                                imgClassName="group-hover:scale-105 transition-transform duration-200"
                                overlaySize="md"
                              />
                            ) : (
                              <div className="w-full aspect-square bg-muted rounded-md sm:rounded-lg mb-2 sm:mb-3 flex items-center justify-center">
                                <span className="text-muted-foreground text-[10px] sm:text-xs">Resim Yok</span>
                              </div>
                            )}
                            <div className="flex-1 flex flex-col">
                              <p className="font-medium text-foreground text-xs sm:text-sm line-clamp-2 mb-1 sm:mb-2">{product.name}</p>
                              <div className="mt-auto">
                                <p className="text-primary font-bold text-sm sm:text-base mb-0.5 sm:mb-1">₺{product.salePrice.toFixed(2)}</p>
                                <p className="text-[10px] sm:text-xs text-muted-foreground">Stok: {product.stock}</p>
                              </div>
                            </div>
                          </button>
                        </TooltipTrigger>
                        <TooltipContent side="top" className="max-w-xs">
                          <p className="font-semibold">{product.name}</p>
                          <p className="text-xs text-muted-foreground mt-1">
                            Fiyat: ₺{product.salePrice.toFixed(2)} • Stok: {product.stock}
                          </p>
                        </TooltipContent>
                      </Tooltip>
                    ))}
                  </div>
                </TooltipProvider>
              )}
            </div>
          </div>

          {/* Right Column - Cart & Payment */}
          <div className="lg:col-span-1 order-1 lg:order-2">
            <Card className="p-4 sm:p-6 bg-card border border-border lg:sticky lg:top-6 flex flex-col">
              {/* Compact Total Bar - MOVED TO TOP */}
              <div className="space-y-2 pb-4 border-b border-border flex-shrink-0">
                {/* Total Display */}
                <div className="flex items-center justify-end px-2 py-1">
                  <span className="text-2xl font-bold text-primary">₺{total.toFixed(2)}</span>
                </div>

                {/* Payment Button */}
                <Button
                  onClick={() => setShowPaymentModal(true)}
                  disabled={isProcessing || cart.length === 0}
                  size="lg"
                  className="w-full h-14 text-lg bg-primary hover:bg-primary/90 text-primary-foreground font-semibold touch-manipulation"
                >
                  {isProcessing ? (
                    <Loader2 className="w-5 h-5 animate-spin mr-2" />
                  ) : (
                    <DollarSign className="w-5 h-5 mr-2" />
                  )}
                  Ödeme Al
                  <span className="ml-auto text-xs opacity-70">F1</span>
                </Button>

                {/* Internet Sale Button */}
                <Button
                  onClick={openInternetSaleModal}
                  disabled={isProcessing || cart.length === 0}
                  variant="outline"
                  className="w-full h-12 text-base border-border touch-manipulation"
                >
                  <Globe className="w-4 h-4 mr-2" />
                  İnternetten Satış
                </Button>

                {/* Clear Cart Button */}
                {cart.length > 0 && !isProcessing && (
                  <Button
                    onClick={clearCartWithConfirmation}
                    variant="ghost"
                    size="sm"
                    className="w-full text-muted-foreground text-xs"
                  >
                    <X className="w-3 h-3 mr-1" />
                    Sepeti Temizle
                    <span className="ml-auto text-xs opacity-60">ESC</span>
                  </Button>
                )}
              </div>

              {/* Cart Items */}
              <div className="mt-4 space-y-2">
                {cart.length === 0 ? (
                  <p className="text-muted-foreground text-sm text-center py-8">Sepet boş</p>
                ) : (
                  cart.slice().reverse().map((item, index) => (
                    <div
                      key={item.productId}
                      className="flex items-center gap-3 p-3 bg-muted rounded-lg border border-border"
                    >
                      {/* Product Image */}
                      {item.imageUrl ? (
                        <div className="w-12 h-12 flex-shrink-0 overflow-hidden rounded-md bg-background">
                          <img
                            src={item.imageUrl}
                            alt={item.productName}
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                        </div>
                      ) : (
                        <div className="w-12 h-12 flex-shrink-0 bg-background rounded-md flex items-center justify-center border border-border">
                          <span className="text-muted-foreground text-xs"></span>
                        </div>
                      )}

                      {/* Product Info */}
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-foreground text-sm truncate">{item.productName}</p>
                        <p className="text-primary font-semibold text-sm">
                          ₺{item.unitPrice.toFixed(2)} × {item.quantity} = ₺{(item.unitPrice * item.quantity).toFixed(2)}
                        </p>
                      </div>

                      {/* Quantity Controls */}
                      <div className="flex items-center gap-1 sm:gap-2 flex-shrink-0">
                        <Button
                          onClick={() => updateQuantity(item.productId, item.quantity - 1)}
                          size="sm"
                          variant="outline"
                          className="h-8 w-8 sm:h-9 sm:w-9 p-0 border-border touch-manipulation active:scale-95 transition-transform"
                          disabled={isProcessing}
                        >
                          <Minus className="w-3 h-3 sm:w-4 sm:h-4" />
                        </Button>
                        <input
                          type="number"
                          inputMode="numeric"
                          min="1"
                          max={item.stock}
                          value={item.quantity}
                          onChange={(e) => {
                            const newQty = parseInt(e.target.value) || 1
                            updateQuantity(item.productId, newQty)
                          }}
                          className="w-10 sm:w-12 h-8 sm:h-9 text-center font-semibold text-foreground text-sm sm:text-base bg-background border border-border rounded-md focus:outline-none focus:ring-2 focus:ring-primary"
                          disabled={isProcessing}
                        />
                        <Button
                          onClick={() => updateQuantity(item.productId, item.quantity + 1)}
                          size="sm"
                          variant="outline"
                          className="h-8 w-8 sm:h-9 sm:w-9 p-0 border-border touch-manipulation active:scale-95 transition-transform"
                          disabled={isProcessing}
                        >
                          <Plus className="w-3 h-3 sm:w-4 sm:h-4" />
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>
        </div>
      </div>

      {/* Product Selection Modal */}
      {showProductSelectionModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <Card className="w-full max-w-md bg-card border border-border">
            <div className="p-6">
              <h2 className="text-xl font-bold text-foreground mb-4">Hangi ürünü satıyorsunuz?</h2>
              <div className="space-y-3 max-h-[60vh] overflow-y-auto">
                {matchingProducts.map((product) => (
                  <Card
                    key={product.id}
                    className="p-4 hover:bg-muted cursor-pointer border hover:border-primary/30 transition-all"
                    onClick={() => handleProductSelection(product)}
                  >
                    <div className="space-y-2">
                      {product.parentProductId ? (
                        <span className="text-xs bg-muted text-muted-foreground px-2 py-1 rounded inline-block border border-border">
                          BÖLÜNMÜŞ ÜRÜN
                        </span>
                      ) : (
                        <span className="text-xs bg-muted text-muted-foreground px-2 py-1 rounded inline-block border border-border">
                          TOPTAN ÜRÜN
                        </span>
                      )}
                      <p className="font-semibold text-foreground">{product.name}</p>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">
                          Stok: {product.stock} {product.unit}
                        </span>
                        <span className="font-bold text-primary">₺{product.salePrice.toFixed(2)}</span>
                      </div>
                      {product.weight && (
                        <span className="text-xs text-muted-foreground">Ağırlık: {product.weight}kg</span>
                      )}
                    </div>
                  </Card>
                ))}
              </div>
              <Button
                onClick={() => setShowProductSelectionModal(false)}
                variant="outline"
                className="w-full mt-4 border-border text-foreground hover:bg-muted"
              >
                İptal
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Payment Modal */}
      <PaymentModal
        open={showPaymentModal}
        onOpenChange={setShowPaymentModal}
        cart={cart}
        subtotal={subtotal}
        discount={discount}
        setDiscount={setDiscount}
        selectedCustomerId={selectedCustomerId}
        setSelectedCustomerId={setSelectedCustomerId}
        customers={customers}
        customersLoading={customersLoading}
        isProcessing={isProcessing}
        onPayment={handlePayment}
      />

      {/* Internet Sale Modal */}
      <InternetSaleModal
        key={internetSaleModalKey}
        open={showInternetSaleModal}
        onOpenChange={setShowInternetSaleModal}
        onSubmit={handleInternetSale}
        cartTotal={total}
      />

      <BarcodeScannerModal
        open={showBarcodeScanner}
        onOpenChange={setShowBarcodeScanner}
        onScan={(barcode, quantity) => handleBarcodeScanned(barcode, quantity, { showToast: false })}
        continuous
        showQuantityControls
        autoTorchOnStart
        scanCooldownMs={1200}
        title="Satış İçin Okut"
      />

      <StockDepletionModal
        open={showDepletionModal}
        onOpenChange={setShowDepletionModal}
        depletedProducts={depletedProducts}
      />
    </div>
  )
}
