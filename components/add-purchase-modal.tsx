"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { X, Loader2, Plus, Trash2, Package, AlertTriangle } from "lucide-react"
import { SearchableSelect } from "@/components/ui/searchable-select"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useSuppliersContext } from "@/contexts/suppliers-context"
import { useProductsContext } from "@/contexts/products-context"
import { useProductSearchRanking } from "@/contexts/product-search-ranking-context"
import { usePurchaseActions } from "@/hooks/use-purchases"
import { useToast } from "@/hooks/use-toast"
import { useOnlineListingsDialog } from "@/contexts/online-listings-context"
import { formatCurrency } from "@/lib/utils/number-format"
interface PurchaseItem {
  productId: string
  quantity: string
  unitCost: string
  expiryDate: string
}

interface AddPurchaseModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  preSelectedSupplierId?: string
  preSelectedProductId?: string
  onSuccess?: () => void
}

export function AddPurchaseModal({ open, onOpenChange, preSelectedSupplierId, preSelectedProductId, onSuccess }: AddPurchaseModalProps) {
  const [supplierId, setSupplierId] = useState(preSelectedSupplierId || "")
  const [items, setItems] = useState<PurchaseItem[]>([
    { productId: preSelectedProductId || "", quantity: "", unitCost: "", expiryDate: "" },
  ])
  const [showSaveConfirm, setShowSaveConfirm] = useState(false)
  const [showCloseConfirm, setShowCloseConfirm] = useState(false)

  const { suppliers, loading: suppliersLoading } = useSuppliersContext()
  const { products, loading: productsLoading } = useProductsContext()
  const { salesRankByProductId } = useProductSearchRanking()
  const { createPurchase, isProcessing } = usePurchaseActions()
  const { toast } = useToast()
  const { notifyRestocked } = useOnlineListingsDialog()

  // Modal açıldığında veya props değiştiğinde state'i güncelle
  useEffect(() => {
    if (open) {
      setSupplierId(preSelectedSupplierId || "")
      setItems([{ productId: preSelectedProductId || "", quantity: "", unitCost: "", expiryDate: "" }])
    }
  }, [open, preSelectedSupplierId, preSelectedProductId])

  const addItem = () => {
    setItems([...items, { productId: "", quantity: "", unitCost: "", expiryDate: "" }])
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

  const updateItem = (index: number, field: keyof PurchaseItem, value: string) => {
    const newItems = [...items]
    newItems[index][field] = value
    setItems(newItems)
  }

  const calculateTotal = () => {
    return items.reduce((sum, item) => {
      const qty = parseFloat(item.quantity) || 0
      const cost = parseFloat(item.unitCost) || 0
      return sum + qty * cost
    }, 0)
  }

  const resetForm = () => {
    setSupplierId(preSelectedSupplierId || "")
    setItems([{ productId: preSelectedProductId || "", quantity: "", unitCost: "", expiryDate: "" }])
    setShowSaveConfirm(false)
    setShowCloseConfirm(false)
  }

  const handleClose = () => {
    // Check if form is dirty
    const isDirty = items.length !== 1 || items.some((item, index) =>
      item.productId !== (index === 0 ? preSelectedProductId || "" : "") ||
      item.quantity || item.unitCost || item.expiryDate
    ) || supplierId !== (preSelectedSupplierId || "")

    if (isDirty) {
      setShowCloseConfirm(true)
    } else {
      onOpenChange(false)
    }
  }

  const handleConfirmSave = async () => {
    // Validasyon zaten handleSubmit'te yapıldı, burada temiz veriyi alıp kaydedeceğiz
    const validItems = items.filter((item) => item.productId && item.quantity && item.unitCost)

    // Veri dönüşümü
    const purchaseItems = validItems.map((item) => ({
      productId: item.productId,
      quantity: parseFloat(item.quantity),
      unitCost: parseFloat(item.unitCost),
      expiryDate: item.expiryDate ? new Date(item.expiryDate) : null,
    }))

    try {
      await createPurchase(supplierId, purchaseItems)

      const supplierName = suppliers.find((s) => s.id === supplierId)?.name || "Tedarikçi"
      toast({
        title: "Satın Alma Başarılı",
        description: `${validItems.length} ürün ${supplierName}'den alındı. Toplam: ${formatCurrency(calculateTotal())}`,
      })

      onOpenChange(false)
      resetForm()
      onSuccess?.()
      const restocked = new Set(purchaseItems.filter((item) => item.quantity > 0).map((item) => item.productId))
      notifyRestocked(products.filter((product) => restocked.has(product.id)))
    } catch (error: any) {
      toast({
        title: "Hata",
        description: error.message || "Satın alma kaydedilemedi",
        variant: "destructive",
      })
    } finally {
      setShowSaveConfirm(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!supplierId) {
      toast({
        title: "Hata",
        description: "Tedarikçi seçmelisiniz",
        variant: "destructive",
      })
      return
    }

    // Validasyon
    const validItems = items.filter((item) => item.productId && item.quantity && item.unitCost)
    if (validItems.length === 0) {
      // Hangi alan eksik bul
      const firstItem = items[0]
      let missingFields = []
      if (!firstItem.productId) missingFields.push("Ürün")
      if (!firstItem.quantity) missingFields.push("Miktar")
      if (!firstItem.unitCost) missingFields.push("Birim Maliyet")

      toast({
        title: "Hata",
        description: missingFields.length > 0
          ? `Eksik alanlar: ${missingFields.join(", ")}`
          : "En az bir ürün ekleyin ve tüm alanları doldurun",
        variant: "destructive",
      })
      return
    }

    // Onay modalını aç
    setShowSaveConfirm(true)
  }

  if (!open) return null

  const totalAmount = calculateTotal()

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-2 sm:p-4 z-50">
      <Card className="w-full max-w-3xl bg-card border border-border max-h-[95vh] sm:max-h-[90vh] overflow-y-auto">
        <div className="p-4 sm:p-6">
          {/* Header */}
          <div className="flex items-center justify-between mb-4 sm:mb-6">
            <div className="flex items-center gap-2 sm:gap-3">
              <Package className="w-5 h-5 sm:w-6 sm:h-6 text-primary" />
              <h2 className="text-lg sm:text-xl font-bold text-foreground">Stok Alımı</h2>
            </div>
            <button
              onClick={handleClose}
              className="text-muted-foreground hover:text-foreground p-1"
              disabled={isProcessing}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-6">
            {/* Supplier Selection */}
            <div>
              <Label htmlFor="supplier" className="text-xs sm:text-sm">Tedarikçi *</Label>
              <SearchableSelect
                value={supplierId}
                onValueChange={setSupplierId}
                options={suppliers.map((supplier) => ({
                  value: supplier.id,
                  label: `${supplier.name} (${formatCurrency(supplier.totalBalance)})`,
                  searchText: `${supplier.name} ${supplier.phone || ''}`,
                }))}
                placeholder="Tedarikçi seçin..."
                searchPlaceholder="İsim veya telefon ile ara..."
                emptyText="Tedarikçi bulunamadı"
                disabled={isProcessing || suppliersLoading || !!preSelectedSupplierId}
              />
            </div>

            {/* Items List */}
            <div className="space-y-2 sm:space-y-3">
              {preSelectedProductId ? (
                /* Basit form - tek ürün için */
                <div className="space-y-2 sm:space-y-3">
                  {/* Ürün Adı - Sadece gösterim */}
                  <div className="p-2.5 sm:p-3 bg-muted rounded-lg border border-border">
                    <Label className="text-[10px] sm:text-xs text-muted-foreground">Ürün</Label>
                    <p className="font-medium text-foreground text-sm sm:text-base truncate" title={products.find(p => p.id === preSelectedProductId)?.name}>
                      {products.find(p => p.id === preSelectedProductId)?.name || "Ürün yükleniyor..."}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:gap-3">
                    {/* Quantity */}
                    <div>
                      <Label className="text-xs sm:text-sm">Miktar *</Label>
                      <Input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0"
                        value={items[0].quantity}
                        onChange={(e) => updateItem(0, "quantity", e.target.value)}
                        placeholder="0"
                        disabled={isProcessing}
                        className="h-10"
                      />
                    </div>

                    {/* Unit Cost */}
                    <div>
                      <Label className="text-xs sm:text-sm">Birim Maliyet *</Label>
                      <Input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0"
                        value={items[0].unitCost}
                        onChange={(e) => updateItem(0, "unitCost", e.target.value)}
                        placeholder="0.00"
                        disabled={isProcessing}
                        className="h-10"
                      />
                    </div>

                    {/* Expiry Date */}
                    <div className="col-span-2">
                      <Label className="text-xs sm:text-sm">SKT (Opsiyonel)</Label>
                      <Input
                        type="date"
                        value={items[0].expiryDate}
                        onChange={(e) => updateItem(0, "expiryDate", e.target.value)}
                        disabled={isProcessing}
                        className="h-10"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                /* Gelişmiş form - birden fazla ürün */
                <>
                  <Label>Ürünler *</Label>
                  {items.map((item, index) => (
                    <div key={index} className="p-4 bg-muted rounded-lg border border-border space-y-3">
                      <div className="flex items-start justify-between">
                        <p className="text-sm font-medium text-foreground">Ürün {index + 1}</p>
                        {items.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeItem(index)}
                            className="text-destructive hover:text-destructive/80"
                            disabled={isProcessing}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        {/* Product */}
                        <div className="col-span-2">
                          <Label>Ürün</Label>
                          <SearchableSelect
                            value={item.productId}
                            onValueChange={(value) => updateItem(index, "productId", value)}
                            options={products
                              .filter((p) => !p.isArchived)
                              .map((product) => ({
                                value: product.id,
                                label: `${product.name} (Stok: ${product.stock} ${product.unit})`,
                                searchText: `${product.name} ${product.barcode || ''} ${product.stock} ${product.unit}`,
                                meta: { barcode: product.barcode || null },
                              }))}
                            placeholder="Ürün seçin..."
                            searchPlaceholder="İsim veya barkod ile ara..."
                            emptyText="Ürün bulunamadı"
                            disabled={isProcessing || productsLoading}
                            businessRankByValue={salesRankByProductId}
                            exactMatchMetaKey="barcode"
                          />
                        </div>

                        {/* Quantity */}
                        <div>
                          <Label>Miktar</Label>
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            value={item.quantity}
                            onChange={(e) => updateItem(index, "quantity", e.target.value)}
                            placeholder="0"
                            disabled={isProcessing}
                          />
                        </div>

                        {/* Unit Cost */}
                        <div>
                          <Label>Birim Maliyet (TL)</Label>
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            value={item.unitCost}
                            onChange={(e) => updateItem(index, "unitCost", e.target.value)}
                            placeholder="0.00"
                            disabled={isProcessing}
                          />
                        </div>

                        {/* Expiry Date */}
                        <div className="col-span-2">
                          <Label>SKT (Opsiyonel)</Label>
                          <Input
                            type="date"
                            value={item.expiryDate}
                            onChange={(e) => updateItem(index, "expiryDate", e.target.value)}
                            disabled={isProcessing}
                          />
                        </div>

                        {/* Subtotal */}
                        {item.quantity && item.unitCost && (
                          <div className="col-span-2 pt-2 border-t border-border">
                            <p className="text-sm text-muted-foreground">
                              Ara Toplam:{" "}
                              <span className="font-semibold text-foreground">
                                {formatCurrency(parseFloat(item.quantity) * parseFloat(item.unitCost))}
                              </span>
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}

                  {/* Add Item Button */}
                  <Button
                    type="button"
                    onClick={addItem}
                    variant="outline"
                    className="w-full border-dashed"
                    disabled={isProcessing}
                  >
                    <Plus className="w-4 h-4 mr-2" />
                    Ürün Ekle
                  </Button>
                </>
              )}
            </div>

            {/* Total */}
            <div className="p-3 sm:p-4 bg-primary/10 rounded-lg border border-primary/20">
              <div className="flex items-center justify-between">
                <p className="text-sm sm:text-lg font-semibold text-foreground">TOPLAM</p>
                <p className="text-xl sm:text-2xl font-bold text-primary">{formatCurrency(totalAmount)}</p>
              </div>
              <p className="text-[10px] sm:text-xs text-muted-foreground mt-1 sm:mt-2">
                Bu tutar tedarikçi borcuna eklenecektir.
              </p>
            </div>

            {/* Buttons */}
            <div className="flex gap-2 sm:gap-3">
              <Button
                type="button"
                onClick={handleClose}
                variant="outline"
                className="flex-1 h-10 sm:h-11 text-sm"
                disabled={isProcessing}
              >
                İptal
              </Button>
              <Button
                type="submit"
                className="flex-1 h-10 sm:h-11 text-sm"
                disabled={isProcessing || totalAmount === 0}
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    <span className="hidden sm:inline">Satın Alım Yapılıyor...</span>
                    <span className="sm:hidden">Alınıyor...</span>
                  </>
                ) : (
                  <>
                    <span className="hidden sm:inline">Satın Almayı Tamamla</span>
                    <span className="sm:hidden">Tamamla</span>
                  </>
                )}
              </Button>
            </div>
          </form>
        </div>
      </Card>

      {/* Save Confirmation Dialog */}
      <AlertDialog open={showSaveConfirm} onOpenChange={setShowSaveConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Satın Alımı Onayla</AlertDialogTitle>
            <AlertDialogDescription className="space-y-3" asChild>
              <div className="space-y-3">
                <div className="flex items-center gap-2 p-3 bg-primary/10 rounded-md">
                  <Package className="w-5 h-5 text-primary" />
                  <span className="font-medium text-primary">
                    {items.filter(i => i.productId).length} Çeşit Ürün
                  </span>
                </div>
                <div className="text-sm text-foreground">
                  Toplam <span className="font-bold">{formatCurrency(totalAmount)}</span> tutarında ürün girişi yapılacaktır.
                  Bu işlem stok miktarlarını artıracak ve tedarikçi bakiyesine işlenecektir.
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isProcessing}>Vazgeç</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault()
                handleConfirmSave()
              }}
              disabled={isProcessing}
              className="bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {isProcessing ? "İşleniyor..." : "Onayla ve Kaydet"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Close Confirmation Dialog */}
      <AlertDialog open={showCloseConfirm} onOpenChange={setShowCloseConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="w-5 h-5" />
              Değişiklikler Kaybolacak
            </AlertDialogTitle>
            <AlertDialogDescription>
              Girdiğiniz veriler kaydedilmedi. Sayfadan ayrılırsanız tüm değişiklikleriniz silinecektir.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>İptal (Düzenlemeye Dön)</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setShowCloseConfirm(false)
                onOpenChange(false)
                resetForm()
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Kapat ve Sil
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div >
  )
}
