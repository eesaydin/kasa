"use client"

import { useState, useEffect, useMemo } from "react"
import { format } from "date-fns"
import { tr } from "date-fns/locale"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Loader2, AlertTriangle, CreditCard, Banknote, Wallet, Calendar, Plus, Trash2, Globe, Store } from "lucide-react"
import { SearchableSelect } from "@/components/ui/searchable-select"
import { useCustomersContext } from "@/contexts/customers-context"
import { useProductsContext } from "@/contexts/products-context"
import { useProductSearchRanking } from "@/contexts/product-search-ranking-context"
import { useSaleActions } from "@/hooks/use-sales"
import { useToast } from "@/hooks/use-toast"
import { Sale, SaleItem, SaleChannel } from "@/types"
import { formatCurrency } from "@/lib/utils/number-format"
import {
  getNetRate,
  getCommissionPercentage,
  getChannelLabel,
  convertUnitPriceBetweenChannels,
} from "@/lib/utils/commission"

interface EditSaleModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  sale: Sale | null
}

interface SaleItemForm {
  productId: string
  productName: string
  quantity: string
  unitPrice: string
  unitCost: string
}

export function EditSaleModal({ open, onOpenChange, sale }: EditSaleModalProps) {
  const [customerId, setCustomerId] = useState<string>("")
  const [customerName, setCustomerName] = useState<string>("")
  const [paymentType, setPaymentType] = useState<'cash' | 'card' | 'credit'>('cash')
  const [timestamp, setTimestamp] = useState<string>("")
  const [items, setItems] = useState<SaleItemForm[]>([])
  const [useCustomTotal, setUseCustomTotal] = useState(false)
  const [customTotal, setCustomTotal] = useState<string>("")
  const [channel, setChannel] = useState<SaleChannel>("pos")
  const [channelNote, setChannelNote] = useState<string>("")

  const { customers, loading: customersLoading } = useCustomersContext()
  const { products, loading: productsLoading } = useProductsContext()
  const { salesRankByProductId } = useProductSearchRanking()
  const { updateSale, isProcessing } = useSaleActions()
  const { toast } = useToast()

  // Load sale data when modal opens
  useEffect(() => {
    if (open && sale) {
      setCustomerId(sale.customerId || "")
      setCustomerName(sale.customerName || "")
      setPaymentType(sale.paymentType)
      setChannel(sale.channel || "pos")
      setChannelNote(sale.channelNote || "")

      // Convert Firestore Timestamp or Date to date string for input
      if (sale.timestamp) {
        const date = typeof (sale.timestamp as any).toDate === 'function'
          ? (sale.timestamp as any).toDate()
          : sale.timestamp instanceof Date
            ? sale.timestamp
            : new Date(sale.timestamp as any)
        const dateStr = format(date, "yyyy-MM-dd'T'HH:mm", { locale: tr })
        setTimestamp(dateStr)
      }

      // Load items (with safety check)
      if (sale.items && Array.isArray(sale.items) && sale.items.length > 0) {
        const formItems: SaleItemForm[] = sale.items.map((item) => ({
          productId: item.productId || "",
          productName: item.productName || "",
          quantity: (item.quantity || 0).toString(),
          unitPrice: (item.unitPrice || 0).toString(),
          unitCost: (item.unitCost || 0).toString(),
        }))
        setItems(formItems)
      } else {
        // If no items, start with one empty item
        setItems([{ productId: "", productName: "", quantity: "1", unitPrice: "0", unitCost: "0" }])
      }

      setUseCustomTotal(false)
      setCustomTotal("")
    }
  }, [open, sale])

  const selectedCustomer = customers?.find((c) => c.id === customerId)

  // Calculate total from items or use custom
  const calculatedTotal = items.reduce((sum, item) => {
    const qty = parseFloat(item.quantity) || 0
    const price = parseFloat(item.unitPrice) || 0
    return sum + (qty * price)
  }, 0)

  const existingDiscount = sale?.discount || 0
  const calculatedTotalAfterDiscount = Math.max(0, calculatedTotal - existingDiscount)
  const finalTotal = useCustomTotal ? (parseFloat(customTotal) || 0) : calculatedTotalAfterDiscount

  // Warning checks
  const isChangingToCredit = sale?.paymentType !== 'credit' && paymentType === 'credit'
  const isChangingFromCredit = sale?.paymentType === 'credit' && paymentType !== 'credit'
  const isChangingCustomer = sale?.customerId !== customerId && paymentType === 'credit'
  const originalQuantitiesByProduct = useMemo(() => {
    const quantities = new Map<string, number>()

    sale?.items?.forEach((item) => {
      if (!item.productId) return
      quantities.set(item.productId, (quantities.get(item.productId) || 0) + (item.quantity || 0))
    })

    return quantities
  }, [sale])

  const getProductOptions = (currentItem: SaleItemForm) => {
    const activeOptions = (products || [])
      .filter((product) => {
        if (product.isArchived || product.isDeleted) return false

        const availableStock = (product.stock || 0) + (originalQuantitiesByProduct.get(product.id) || 0)
        return availableStock > 0 || product.id === currentItem.productId
      })
      .map((product) => ({
        value: product.id,
        label: product.name,
        searchText: [product.name, product.barcode, product.category].filter(Boolean).join(" "),
        meta: { barcode: product.barcode || null },
      }))

    if (
      currentItem.productId &&
      !activeOptions.some((option) => option.value === currentItem.productId)
    ) {
      activeOptions.unshift({
        value: currentItem.productId,
        label: `${currentItem.productName || "Pasif ürün"} (pasif)`,
        searchText: currentItem.productName || currentItem.productId,
        meta: { barcode: null },
      })
    }

    return activeOptions
  }

  const addItem = () => {
    setItems([...items, { productId: "", productName: "", quantity: "1", unitPrice: "0", unitCost: "0" }])
  }

  const removeItem = (index: number) => {
    if (items.length === 1) {
      toast({
        title: "Uyarı",
        description: "En az bir ürün olmalıdır",
        variant: "destructive",
      })
      return
    }
    setItems(items.filter((_, i) => i !== index))
  }

  const updateItem = (index: number, field: keyof SaleItemForm, value: string) => {
    const newItems = [...items]
    newItems[index][field] = value

    // If product is changed, update name, price, and cost
    if (field === "productId" && products) {
      const product = products.find((p) => p.id === value)
      if (product) {
        newItems[index].productName = product.name
        const netRate = getNetRate(channel)
        const effectivePrice = channel === "pos"
          ? product.salePrice
          : Number((product.salePrice * netRate).toFixed(2))
        newItems[index].unitPrice = effectivePrice.toString()
        newItems[index].unitCost = (product.averageCost || 0).toString()
      }
    }

    setItems(newItems)
  }

  const handleChannelChange = (newChannel: SaleChannel) => {
    if (newChannel === channel) return

    const oldChannel = channel
    const oldNetRate = getNetRate(oldChannel)
    const newNetRate = getNetRate(newChannel)

    // Convert existing item prices based on the new channel's net rate
    const updatedItems = items.map((item) => {
      const currentPrice = parseFloat(item.unitPrice)
      if (isNaN(currentPrice) || currentPrice <= 0) return item

      const convertedPrice = convertUnitPriceBetweenChannels(currentPrice, oldChannel, newChannel)
      return {
        ...item,
        unitPrice: convertedPrice.toString(),
      }
    })

    setItems(updatedItems)
    setChannel(newChannel)

    // If using custom total, also convert it proportionally
    if (useCustomTotal && customTotal) {
      const currentCustomTotal = parseFloat(customTotal)
      if (!isNaN(currentCustomTotal) && currentCustomTotal > 0 && oldNetRate > 0) {
        const convertedCustomTotal = (currentCustomTotal / oldNetRate) * newNetRate
        setCustomTotal(Number(convertedCustomTotal.toFixed(2)).toString())
      }
    }

    const newCommission = getCommissionPercentage(newChannel)
    if (newChannel !== "pos" || oldChannel !== "pos") {
      toast({
        title: `Kanal: ${getChannelLabel(newChannel)}`,
        description: newChannel === "pos"
          ? "Mağaza fiyatlarına güncellendi."
          : `%${newCommission} platform oranına göre güncellendi.`,
      })
    }
  }

  const handleSubmit = async () => {
    if (!sale) return

    // Validation
    if (items.length === 0) {
      toast({
        title: "Hata",
        description: "En az bir ürün eklemelisiniz",
        variant: "destructive",
      })
      return
    }

    for (const item of items) {
      const quantity = Number(item.quantity)
      const unitPrice = Number(item.unitPrice)
      const unitCost = Number(item.unitCost || 0)

      if (!item.productId) {
        toast({
          title: "Hata",
          description: "Tüm ürünleri seçmelisiniz",
          variant: "destructive",
        })
        return
      }
      if (!Number.isFinite(quantity) || quantity <= 0) {
        toast({
          title: "Hata",
          description: "Geçerli miktar girmelisiniz",
          variant: "destructive",
        })
        return
      }
      if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        toast({
          title: "Hata",
          description: "Geçerli birim fiyat girmelisiniz",
          variant: "destructive",
        })
        return
      }
      if (!Number.isFinite(unitCost) || unitCost < 0) {
        toast({
          title: "Hata",
          description: "Ürün maliyeti geçersiz görünüyor",
          variant: "destructive",
        })
        return
      }
    }

    if (paymentType === 'credit' && !customerId) {
      toast({
        title: "Hata",
        description: "Veresiye satış için müşteri seçmelisiniz",
        variant: "destructive",
      })
      return
    }

    if (!timestamp) {
      toast({
        title: "Hata",
        description: "Tarih ve saat girmelisiniz",
        variant: "destructive",
      })
      return
    }

    const saleDate = new Date(timestamp)
    if (Number.isNaN(saleDate.getTime())) {
      toast({
        title: "Hata",
        description: "Geçerli bir tarih ve saat girmelisiniz",
        variant: "destructive",
      })
      return
    }

    if (useCustomTotal && (!customTotal || parseFloat(customTotal) <= 0)) {
      toast({
        title: "Hata",
        description: "Geçerli bir toplam tutar girmelisiniz",
        variant: "destructive",
      })
      return
    }

    if (channel === "other" && !channelNote.trim()) {
      toast({
        title: "Hata",
        description: "Diğer satış kanalı için platform adı girmelisiniz",
        variant: "destructive",
      })
      return
    }

    if (productsLoading) {
      toast({
        title: "Hata",
        description: "Ürün stokları yüklenmeden satış güncellenemez",
        variant: "destructive",
      })
      return
    }

    const requestedQuantities = new Map<string, { quantity: number; productName: string }>()
    for (const item of items) {
      const current = requestedQuantities.get(item.productId)
      requestedQuantities.set(item.productId, {
        quantity: (current?.quantity || 0) + Number(item.quantity),
        productName: item.productName || current?.productName || "Ürün",
      })
    }

    for (const [productId, requested] of requestedQuantities) {
      const product = products?.find((p) => p.id === productId)
      const originalQuantity = originalQuantitiesByProduct.get(productId) || 0

      if (!product) {
        if (requested.quantity > originalQuantity) {
          toast({
            title: "Hata",
            description: `${requested.productName} pasif olduğu için miktarı artırılamaz veya yeni satıra eklenemez`,
            variant: "destructive",
          })
          return
        }

        continue
      }

      const availableStock = (product.stock || 0) + originalQuantity
      if (requested.quantity > availableStock) {
        toast({
          title: "Yetersiz stok",
          description: `${requested.productName} için kullanılabilir stok ${availableStock}, istenen ${requested.quantity}`,
          variant: "destructive",
        })
        return
      }
    }

    try {
      const saleItems: SaleItem[] = items.map((item) => ({
        productId: item.productId,
        productName: item.productName,
        quantity: Number(item.quantity),
        unitPrice: Number(item.unitPrice),
        unitCost: Number(item.unitCost || 0),
        subtotal: Number(item.quantity) * Number(item.unitPrice),
      }))

      const updates: any = {
        paymentType,
        timestamp: saleDate,
        items: saleItems,
      }

      // Update customer info based on payment type
      if (paymentType === 'credit') {
        updates.customerId = customerId
        updates.customerName = customerName || selectedCustomer?.name || ""
      } else {
        updates.customerId = null
        updates.customerName = ""
      }

      // If using custom total, add it
      if (useCustomTotal) {
        updates.customTotalAmount = parseFloat(customTotal)
      }

      // Update channel information
      updates.channel = channel
      if (channel === "other" && channelNote.trim()) {
        updates.channelNote = channelNote.trim()
      } else if (channel !== "other") {
        updates.channelNote = ""
      }

      await updateSale(sale.id, updates)

      toast({
        title: "Başarılı",
        description: "Satış güncellendi",
      })

      onOpenChange(false)
    } catch (error) {
      console.error("Error updating sale:", error)
      toast({
        title: "Hata",
        description: error instanceof Error ? error.message : "Satış güncellenirken bir hata oluştu",
        variant: "destructive",
      })
    }
  }

  const handleCustomerChange = (value: string) => {
    setCustomerId(value)
    const customer = customers?.find((c) => c.id === value)
    if (customer) {
      setCustomerName(customer.name)
    }
  }

  if (!sale) return null

  const paymentOptions = [
    { value: 'cash' as const, label: 'Nakit', icon: Banknote },
    { value: 'card' as const, label: 'Kart', icon: CreditCard },
    { value: 'credit' as const, label: 'Veresiye', icon: Wallet },
  ]

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[720px] w-full max-h-[95vh] sm:max-h-[92vh] overflow-hidden p-0 border-zinc-200 rounded-2xl shadow-2xl gap-0" showCloseButton={false}>

        {/* ── Header ── */}
        <div className="relative px-7 pt-7 pb-5">
          <div className="flex items-start justify-between">
            <div>
              <DialogTitle className="text-[12px] font-medium text-zinc-400 uppercase tracking-widest mb-1.5">Satışı Düzenle</DialogTitle>
              <div className="flex items-baseline gap-3">
                <h2 className="text-[28px] font-bold text-zinc-900 tracking-tight tabular-nums leading-none">
                  {formatCurrency(sale.totalAmount)}
                </h2>
                <span className="text-[11px] font-mono text-zinc-400 bg-zinc-100 px-2 py-0.5 rounded-md">
                  #{sale.id.slice(0, 8)}
                </span>
              </div>
            </div>
            <button
              onClick={() => onOpenChange(false)}
              disabled={isProcessing}
              className="w-8 h-8 flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-600 hover:bg-zinc-100 transition-all -mr-1 -mt-1"
              aria-label="Kapat"
            >
              <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
                <path d="M11.7816 4.03157C12.0062 3.80702 12.0062 3.44295 11.7816 3.2184C11.5571 2.99385 11.193 2.99385 10.9685 3.2184L7.50005 6.68682L4.03164 3.2184C3.80708 2.99385 3.44301 2.99385 3.21846 3.2184C2.99391 3.44295 2.99391 3.80702 3.21846 4.03157L6.68688 7.49999L3.21846 10.9684C2.99391 11.193 2.99391 11.557 3.21846 11.7816C3.44301 12.0061 3.80708 12.0061 4.03164 11.7816L7.50005 8.31316L10.9685 11.7816C11.193 12.0061 11.5571 12.0061 11.7816 11.7816C12.0062 11.557 12.0062 11.193 11.7816 10.9684L8.31322 7.49999L11.7816 4.03157Z" fill="currentColor" fillRule="evenodd" clipRule="evenodd" />
              </svg>
            </button>
          </div>

          {/* Warnings */}
          {(isChangingToCredit || isChangingFromCredit || isChangingCustomer) && (
            <div className="mt-4 space-y-2">
              {isChangingToCredit && (
                <div className="flex items-center gap-2.5 px-3.5 py-2.5 bg-amber-50 rounded-xl text-[13px] text-amber-700 leading-snug">
                  <AlertTriangle className="w-4 h-4 text-amber-500 flex-shrink-0" />
                  <span>Ödeme türü <strong>veresiye</strong> olarak değiştirilecek. Bakiyeye <strong>{formatCurrency(finalTotal)}</strong> eklenecek.</span>
                </div>
              )}
              {isChangingFromCredit && (
                <div className="flex items-center gap-2.5 px-3.5 py-2.5 bg-amber-50 rounded-xl text-[13px] text-amber-700 leading-snug">
                  <AlertTriangle className="w-4 h-4 text-amber-500 flex-shrink-0" />
                  <span>Veresiye kaldırılacak. Bakiyeden <strong>{formatCurrency(sale.totalAmount)}</strong> düşülecek.</span>
                </div>
              )}
              {isChangingCustomer && (
                <div className="flex items-center gap-2.5 px-3.5 py-2.5 bg-amber-50 rounded-xl text-[13px] text-amber-700 leading-snug">
                  <AlertTriangle className="w-4 h-4 text-amber-500 flex-shrink-0" />
                  <span>Müşteri değişiyor. Eski müşteriden <strong>{formatCurrency(sale.totalAmount)}</strong> düşülecek, yenisine <strong>{formatCurrency(finalTotal)}</strong> eklenecek.</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ── Scrollable Body ── */}
        <div className="overflow-y-auto max-h-[calc(92vh-220px)] border-t border-zinc-100">

          {/* ─ Products Table ─ */}
          <div className="px-7 pt-6 pb-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-[13px] font-semibold text-zinc-900 uppercase tracking-wide">Ürünler</h3>
              <button
                onClick={addItem}
                type="button"
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-indigo-600 hover:text-indigo-700 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Ekle
              </button>
            </div>

            {/* Table Header */}
            <div className="grid grid-cols-12 gap-3 px-1 pb-2 border-b border-zinc-100">
              <span className="col-span-5 text-[11px] font-medium text-zinc-400 uppercase tracking-wider">Ürün</span>
              <span className="col-span-2 text-[11px] font-medium text-zinc-400 uppercase tracking-wider">Adet</span>
              <span className="col-span-3 text-[11px] font-medium text-zinc-400 uppercase tracking-wider">Fiyat</span>
              <span className="col-span-2 text-[11px] font-medium text-zinc-400 uppercase tracking-wider text-right">Toplam</span>
            </div>

            {/* Table Rows */}
            <div className="divide-y divide-zinc-50">
              {items.map((item, index) => {
                const productOptions = getProductOptions(item)

                return (
                  <div key={index} className="group grid grid-cols-12 gap-3 items-center py-3 px-1 hover:bg-zinc-50/50 -mx-1 rounded-lg transition-colors">
                    <div className="col-span-5">
                      <SearchableSelect
                        value={item.productId}
                        onValueChange={(value) => updateItem(index, "productId", value)}
                        placeholder="Ürün seçin…"
                        options={productOptions}
                        emptyText="Stokta uygun ürün bulunamadı."
                        disabled={productsLoading || productOptions.length === 0}
                        businessRankByValue={salesRankByProductId}
                        exactMatchMetaKey="barcode"
                      />
                    </div>
                    <div className="col-span-2">
                      <Input
                        type="number"
                        inputMode="decimal"
                        min="0.01"
                        step="0.01"
                        value={item.quantity}
                        onChange={(e) => updateItem(index, "quantity", e.target.value)}
                        className="h-9 text-[14px] border-zinc-200 bg-white"
                      />
                    </div>
                    <div className="col-span-3">
                      <Input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.01"
                        value={item.unitPrice}
                        onChange={(e) => updateItem(index, "unitPrice", e.target.value)}
                        className="h-9 text-[14px] border-zinc-200 bg-white"
                      />
                    </div>
                    <div className="col-span-2 flex items-center justify-end gap-1.5">
                      <span className="text-[14px] font-medium text-zinc-900 tabular-nums">
                        {formatCurrency((parseFloat(item.quantity) || 0) * (parseFloat(item.unitPrice) || 0))}
                      </span>
                      <button
                        onClick={() => removeItem(index)}
                        type="button"
                        className="w-7 h-7 flex items-center justify-center rounded-md text-zinc-300 hover:text-red-500 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition-all"
                        title="Sil"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Subtotal Row */}
            <div className="flex items-center justify-between pt-4 mt-2 border-t border-zinc-200 px-1">
              <div className="flex items-center gap-3">
                <Checkbox
                  id="useCustomTotal"
                  checked={useCustomTotal}
                  onCheckedChange={(checked) => setUseCustomTotal(checked as boolean)}
                  className="rounded"
                />
                <label htmlFor="useCustomTotal" className="cursor-pointer text-[13px] text-zinc-500 hover:text-zinc-700 transition-colors select-none">
                  Tutarı manuel belirle
                </label>
              </div>

              {useCustomTotal ? (
                <Input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={customTotal}
                  onChange={(e) => setCustomTotal(e.target.value)}
                  placeholder="0,00"
                  className="h-9 w-32 text-right text-[15px] font-semibold border-zinc-200 tabular-nums"
                />
              ) : (
                <div className="text-right">
                  {existingDiscount > 0 && (
                    <div className="text-[11px] font-medium text-zinc-400">
                      İndirim korundu: -{formatCurrency(existingDiscount)}
                    </div>
                  )}
                  <span className="text-[20px] font-bold text-zinc-900 tabular-nums tracking-tight">
                    {formatCurrency(finalTotal)}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* ─ Settings ─ */}
          <div className="border-t border-zinc-100 px-7 py-6 space-y-5">
            <h3 className="text-[13px] font-semibold text-zinc-900 uppercase tracking-wide">Detaylar</h3>

            {/* Payment Type — Segmented Control */}
            <div>
              <label className="text-[12px] font-medium text-zinc-400 uppercase tracking-wider mb-2 block">Ödeme Yöntemi</label>
              <div className="inline-flex bg-zinc-100 rounded-xl p-1 gap-0.5">
                {paymentOptions.map((opt) => {
                  const Icon = opt.icon
                  const isActive = paymentType === opt.value
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setPaymentType(opt.value)}
                      className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-medium transition-all duration-150 ${isActive
                        ? 'bg-white text-zinc-900 shadow-sm'
                        : 'text-zinc-500 hover:text-zinc-700'
                        }`}
                    >
                      <Icon className="w-4 h-4" />
                      {opt.label}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Two-column: Channel + Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-[12px] font-medium text-zinc-400 uppercase tracking-wider mb-2 block">Satış Kanalı</label>
                <Select value={channel} onValueChange={(value: any) => handleChannelChange(value)}>
                  <SelectTrigger className="h-10 text-[14px] border-zinc-200 bg-white rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pos">
                      <div className="flex items-center gap-2">
                        <Store className="w-4 h-4 text-zinc-400" />
                        <span>Mağaza</span>
                      </div>
                    </SelectItem>
                    <SelectItem value="trendyol">
                      <div className="flex items-center justify-between w-full gap-3">
                        <div className="flex items-center gap-2">
                          <Globe className="w-4 h-4 text-zinc-400" />
                          <span>Trendyol</span>
                        </div>
                        <span className="text-[11px] font-mono text-zinc-400">%26</span>
                      </div>
                    </SelectItem>
                    <SelectItem value="getir">
                      <div className="flex items-center justify-between w-full gap-3">
                        <div className="flex items-center gap-2">
                          <Globe className="w-4 h-4 text-zinc-400" />
                          <span>Getir</span>
                        </div>
                        <span className="text-[11px] font-mono text-zinc-400">%26</span>
                      </div>
                    </SelectItem>
                    <SelectItem value="yemeksepeti">
                      <div className="flex items-center justify-between w-full gap-3">
                        <div className="flex items-center gap-2">
                          <Globe className="w-4 h-4 text-zinc-400" />
                          <span>Yemeksepeti</span>
                        </div>
                        <span className="text-[11px] font-mono text-zinc-400">%22</span>
                      </div>
                    </SelectItem>
                    <SelectItem value="other">
                      <div className="flex items-center justify-between w-full gap-3">
                        <div className="flex items-center gap-2">
                          <Globe className="w-4 h-4 text-zinc-400" />
                          <span>Diğer</span>
                        </div>
                        <span className="text-[11px] font-mono text-zinc-400">%26</span>
                      </div>
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <label className="text-[12px] font-medium text-zinc-400 uppercase tracking-wider mb-2 block">Tarih & Saat</label>
                <div className="relative">
                  <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400 pointer-events-none" />
                  <Input
                    type="datetime-local"
                    value={timestamp}
                    onChange={(e) => setTimestamp(e.target.value)}
                    className="pl-10 h-10 text-[14px] border-zinc-200 bg-white rounded-xl"
                  />
                </div>
              </div>
            </div>

            {/* Channel note for "other" */}
            {channel === "other" && (
              <div>
                <label className="text-[12px] font-medium text-zinc-400 uppercase tracking-wider mb-2 block">Platform Adı</label>
                <Input
                  value={channelNote}
                  onChange={(e) => setChannelNote(e.target.value)}
                  placeholder="Örn: Hepsiburada"
                  className="h-10 text-[14px] border-zinc-200 bg-white rounded-xl"
                />
              </div>
            )}

            {/* Customer (credit only) */}
            {paymentType === 'credit' && (
              <div className="pt-2 border-t border-zinc-100">
                <label className="text-[12px] font-medium text-zinc-400 uppercase tracking-wider mb-2 block">Müşteri</label>
                <Select value={customerId} onValueChange={handleCustomerChange} disabled={customersLoading}>
                  <SelectTrigger className="h-10 text-[14px] border-zinc-200 bg-white rounded-xl">
                    <SelectValue placeholder="Müşteri seçin…" />
                  </SelectTrigger>
                  <SelectContent>
                    {(customers || []).map((customer) => (
                      <SelectItem key={customer.id} value={customer.id}>
                        <div className="flex flex-col">
                          <span className="font-medium">{customer.name}</span>
                          <span className="text-[11px] text-zinc-400">
                            Borç: {formatCurrency(customer.totalBalance)}
                          </span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {selectedCustomer && (
                  <div className="mt-3 flex items-center gap-4 text-[13px]">
                    <div className="flex items-center gap-1.5">
                      <span className="text-zinc-400">Bakiye:</span>
                      <span className={selectedCustomer.totalBalance > 0 ? "text-red-600 font-semibold" : "text-emerald-600 font-semibold"}>
                        {formatCurrency(selectedCustomer.totalBalance)}
                      </span>
                    </div>
                    {isChangingToCredit && (
                      <>
                        <span className="text-zinc-200">|</span>
                        <div className="flex items-center gap-1.5">
                          <span className="text-zinc-400">Yeni:</span>
                          <span className="text-red-600 font-semibold">{formatCurrency(selectedCustomer.totalBalance + finalTotal)}</span>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* ── Footer ── */}
        <div className="flex items-center justify-between px-7 py-4 border-t border-zinc-200 bg-zinc-50/80">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            disabled={isProcessing}
            className="text-[13px] font-medium text-zinc-500 hover:text-zinc-700 transition-colors disabled:opacity-50"
          >
            İptal
          </button>
          <Button
            onClick={handleSubmit}
            disabled={isProcessing || (paymentType === 'credit' && !customerId)}
            className="h-10 px-6 text-[14px] font-semibold bg-zinc-900 text-white hover:bg-zinc-800 rounded-xl shadow-sm transition-all disabled:opacity-50"
          >
            {isProcessing ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Kaydediliyor…
              </>
            ) : (
              "Kaydet"
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
