"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { X, Loader2, Plus, Trash2, AlertTriangle, ArrowRightLeft } from "lucide-react"
import { SearchableSelect } from "@/components/ui/searchable-select"
import { useSuppliersContext } from "@/contexts/suppliers-context"
import { useProductsContext } from "@/contexts/products-context"
import { useProductSearchRanking } from "@/contexts/product-search-ranking-context"
import { usePurchaseActions } from "@/hooks/use-purchases"
import { useToast } from "@/hooks/use-toast"
import { Purchase } from "@/types"
import { formatCurrency } from "@/lib/utils/number-format"
interface PurchaseItemForm {
  productId: string
  quantity: string
  unitCost: string
  expiryDate: string
}

interface EditPurchaseModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  purchase: Purchase | null
  editItemIndex?: number // Optional: if provided, only edit this specific item
  onSuccess?: () => void
}

export function EditPurchaseModal({ open, onOpenChange, purchase, editItemIndex, onSuccess }: EditPurchaseModalProps) {
  const [items, setItems] = useState<PurchaseItemForm[]>([])
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>("")

  const { suppliers, loading: suppliersLoading } = useSuppliersContext()
  const { products, loading: productsLoading } = useProductsContext()
  const { salesRankByProductId } = useProductSearchRanking()
  const { updatePurchase, deletePurchase, isProcessing } = usePurchaseActions()
  const { toast } = useToast()

  // Modal açıldığında mevcut purchase verilerini yükle
  useEffect(() => {
    if (open && purchase) {
      setSelectedSupplierId(purchase.supplierId || "")

      // If editItemIndex is provided, only load that specific item
      const itemsToEdit = editItemIndex !== undefined
        ? [purchase.items[editItemIndex]]
        : purchase.items;

      const formItems: PurchaseItemForm[] = itemsToEdit.map((item) => ({
        productId: item.productId,
        quantity: item.quantity.toString(),
        unitCost: item.unitCost.toString(),
        expiryDate: item.expiryDate
          ? (item.expiryDate instanceof Date
            ? item.expiryDate.toISOString().split('T')[0]
            : new Date((item.expiryDate as any).toMillis()).toISOString().split('T')[0])
          : "",
      }))
      setItems(formItems)
    }
  }, [open, purchase, editItemIndex])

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

  const updateItem = (index: number, field: keyof PurchaseItemForm, value: string) => {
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

  const handleSubmit = async () => {
    if (!purchase) return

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
      if (!item.productId) {
        toast({
          title: "Hata",
          description: "Tüm ürünleri seçmelisiniz",
          variant: "destructive",
        })
        return
      }
      if (!item.quantity || parseFloat(item.quantity) <= 0) {
        toast({
          title: "Hata",
          description: "Geçerli miktar girmelisiniz",
          variant: "destructive",
        })
        return
      }
      if (!item.unitCost || parseFloat(item.unitCost) <= 0) {
        toast({
          title: "Hata",
          description: "Geçerli birim fiyat girmelisiniz",
          variant: "destructive",
        })
        return
      }
    }

    if (!selectedSupplierId) {
      toast({
        title: "Hata",
        description: "Lütfen bir tedarikçi seçin",
        variant: "destructive",
      })
      return
    }

    try {
      const purchaseItems = items.map((item) => {
        const product = products.find((p) => p.id === item.productId)
        return {
          productId: item.productId,
          productName: product?.name || "",
          quantity: parseFloat(item.quantity),
          unitCost: parseFloat(item.unitCost),
          expiryDate: item.expiryDate ? new Date(item.expiryDate) : null,
        }
      })

      const existingItems = purchase.items.map((item) => ({
        productId: item.productId,
        productName: item.productName || "",
        quantity: item.quantity,
        unitCost: item.unitCost,
        expiryDate: item.expiryDate
          ? (item.expiryDate instanceof Date
            ? item.expiryDate
            : new Date((item.expiryDate as any).seconds * 1000))
          : null,
      }))

      // If editing a single item, update only that item in the purchase
      let updatedItems = purchaseItems;
      if (editItemIndex !== undefined) {
        updatedItems = [...existingItems];
        updatedItems[editItemIndex] = purchaseItems[0]; // Replace only the edited item
      }

      await updatePurchase(purchase.id, {
        supplierId: selectedSupplierId,
        items: updatedItems,
      })

      toast({
        title: "Başarılı",
        description: "Satın alma güncellendi",
      })

      onSuccess?.()
      onOpenChange(false)
    } catch (error: any) {
      console.error("Update purchase error:", error)
      toast({
        title: "Hata",
        description: error.message || "Satın alma güncellenirken bir hata oluştu",
        variant: "destructive",
      })
    }
  }

  const handleDelete = async () => {
    if (!purchase) return

    const isSingleItemDelete = editItemIndex !== undefined && purchase.items.length > 1;

    const confirmationMessage = isSingleItemDelete
      ? "Bu ürünü satın alma kaydından silmek istediğinizden emin misiniz? Bu işlem:\n\n" +
      "- Sadece bu ürünün stok girişini iptal edecek\n" +
      "- Tedarikçi borcunu bu ürün tutarı kadar düşürecek\n" +
      "- Diğer ürünler etkilenmeyecek\n\n" +
      "Devam etmek istiyor musunuz?"
      : "Bu satın alma kaydını TAMAMEN silmek istediğinizden emin misiniz? Bu işlem:\n\n" +
      "- Tüm ürünlerin stoklarını azaltacak\n" +
      "- Tedarikçi borcunu düşürecek\n" +
      "- Geri alınamaz\n\n" +
      "Devam etmek istiyor musunuz?";

    const confirmed = window.confirm(confirmationMessage)

    if (!confirmed) return

    try {
      if (isSingleItemDelete) {
        // Remove only the specific item
        const updatedItems = [...purchase.items];
        updatedItems.splice(editItemIndex, 1);

        // Convert items to match the expected type for updatePurchase
        const formattedItems = updatedItems.map(item => ({
          productId: item.productId,
          productName: item.productName,
          quantity: item.quantity,
          unitCost: item.unitCost,
          expiryDate: item.expiryDate
            ? (item.expiryDate instanceof Date
              ? item.expiryDate
              : new Date((item.expiryDate as any).seconds * 1000))
            : null
        }));

        await updatePurchase(purchase.id, {
          supplierId: purchase.supplierId,
          items: formattedItems
        });

        toast({
          title: "Başarılı",
          description: "Ürün satın alma kaydından silindi",
        })
      } else {
        // Delete the entire purchase
        await deletePurchase(purchase.id)

        toast({
          title: "Başarılı",
          description: "Satın alma kaydı silindi",
        })
      }

      onSuccess?.()
      onOpenChange(false)
    } catch (error: any) {
      console.error("Delete purchase error:", error)
      toast({
        title: "Hata",
        description: error.message || "Silme işlemi sırasında bir hata oluştu",
        variant: "destructive",
      })
    }
  }

  if (!open || !purchase) return null

  const supplier = suppliers.find((s) => s.id === purchase.supplierId)
  const selectedSupplier = suppliers.find((s) => s.id === selectedSupplierId)
  const isSupplierChanged = Boolean(
    purchase && selectedSupplierId && selectedSupplierId !== purchase.supplierId
  )
  const totalAmount = calculateTotal()

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-2 sm:p-4">
      <Card className="w-full max-w-4xl max-h-[95vh] sm:max-h-[90vh] overflow-y-auto">
        <div className="p-4 sm:p-6">
          {/* Header */}
          <div className="flex items-center justify-between mb-4 sm:mb-6">
            <div className="min-w-0 flex-1">
              <h2 className="text-lg sm:text-2xl font-bold text-foreground">Satın Alma Düzenle</h2>
              <div className="flex flex-wrap items-center gap-1.5 mt-0.5 sm:mt-1 text-xs sm:text-sm text-muted-foreground">
                <span>Tedarikçi: {selectedSupplier?.name || supplier?.name || "Bilinmeyen"}</span>
                {isSupplierChanged && (
                  <span className="inline-flex items-center text-[11px] font-medium text-amber-600 dark:text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20">
                    <ArrowRightLeft className="w-3 h-3 mr-1" />
                    {supplier?.name} → {selectedSupplier?.name}
                  </span>
                )}
              </div>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => onOpenChange(false)}
              disabled={isProcessing}
              className="h-8 w-8 sm:h-9 sm:w-9 flex-shrink-0 ml-2"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </Button>
          </div>

          {/* Supplier Selection */}
          <div className="mb-4 sm:mb-6">
            <div className="flex items-center justify-between mb-1.5">
              <Label className="text-xs sm:text-sm font-medium">Tedarikçi *</Label>
              {isSupplierChanged && (
                <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                  Tedarikçi Değiştiriliyor
                </span>
              )}
            </div>
            <SearchableSelect
              value={selectedSupplierId}
              onValueChange={setSelectedSupplierId}
              options={suppliers.map((s) => ({
                value: s.id,
                label: `${s.name} (${formatCurrency(s.totalBalance)})`,
                searchText: `${s.name} ${s.phone || ""}`,
              }))}
              placeholder="Tedarikçi seçin..."
              searchPlaceholder="İsim veya telefon ile ara..."
              emptyText={suppliersLoading ? "Tedarikçiler yükleniyor..." : "Tedarikçi bulunamadı"}
              disabled={isProcessing || suppliersLoading}
              className="h-10"
            />

            {isSupplierChanged && (
              <div className="mt-2.5 p-3 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200 text-xs sm:text-sm space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
                  <span>Finansal Bakiye Mutabakatı:</span>
                </div>
                <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                  Bu alım kaydı <strong>{supplier?.name || "Eski Tedarikçi"}</strong> borcundan <strong>{formatCurrency(purchase.totalAmount)}</strong> tutarında tamamen düşülecek ve <strong>{selectedSupplier?.name || "Yeni Tedarikçi"}</strong> borcuna aktarılacaktır.
                </p>
                {purchase.items.length > 1 && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-400 font-medium">
                    ℹ️ Bu fişte toplam {purchase.items.length} adet ürün bulunmaktadır. Tedarikçi değiştirildiğinde alım fişinin tamamı yeni tedarikçiye devredilir.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Items */}
          <div className="space-y-3 sm:space-y-4 mb-4 sm:mb-6">
            <div className="flex items-center justify-between">
              <Label className="text-xs sm:text-sm">Ürünler</Label>
              {editItemIndex === undefined && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addItem}
                  disabled={isProcessing}
                  className="h-8 px-2 sm:px-3 text-xs sm:text-sm"
                >
                  <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 sm:mr-2" />
                  <span className="hidden sm:inline">Ürün Ekle</span>
                </Button>
              )}
            </div>

            {items.map((item, index) => {
              const product = products.find((p) => p.id === item.productId)
              return (
                <Card key={index} className="p-3 sm:p-4">
                  <div className="space-y-3 sm:space-y-4">
                    <div className="grid grid-cols-2 gap-2 sm:gap-4">
                      {/* Product Select */}
                      <div className="col-span-2">
                        <Label className="text-xs sm:text-sm">Ürün</Label>
                        <SearchableSelect
                          value={item.productId}
                          onValueChange={(value) => updateItem(index, "productId", value)}
                          options={products.map((p) => ({
                            value: p.id,
                            label: `${p.name} (Stok: ${p.stock})`,
                            searchText: [p.name, p.barcode, p.category, p.stock].filter(Boolean).join(" "),
                            meta: { barcode: p.barcode || null },
                          }))}
                          placeholder="Ürün seçin"
                          searchPlaceholder="İsim, kategori veya barkod ara..."
                          emptyText={productsLoading ? "Ürünler yükleniyor..." : "Ürün bulunamadı"}
                          disabled={isProcessing || productsLoading}
                          className="h-10 mt-1"
                          businessRankByValue={salesRankByProductId}
                          exactMatchMetaKey="barcode"
                        />
                      </div>

                      {/* Quantity */}
                      <div>
                        <Label className="text-xs sm:text-sm">Miktar</Label>
                        <Input
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          min="0"
                          placeholder="0"
                          value={item.quantity}
                          onChange={(e) => updateItem(index, "quantity", e.target.value)}
                          disabled={isProcessing}
                          className="h-10 mt-1"
                        />
                      </div>

                      {/* Unit Cost */}
                      <div>
                        <Label className="text-xs sm:text-sm">Birim (₺)</Label>
                        <Input
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          min="0"
                          placeholder="0.00"
                          value={item.unitCost}
                          onChange={(e) => updateItem(index, "unitCost", e.target.value)}
                          disabled={isProcessing}
                          className="h-10 mt-1"
                        />
                      </div>

                      {/* Expiry Date */}
                      <div className="col-span-2">
                        <Label className="text-xs sm:text-sm">SKT (Opsiyonel)</Label>
                        <Input
                          type="date"
                          value={item.expiryDate}
                          onChange={(e) => updateItem(index, "expiryDate", e.target.value)}
                          disabled={isProcessing}
                          className="h-10 mt-1"
                        />
                      </div>
                    </div>

                    {/* Item Total */}
                    {item.quantity && item.unitCost && (
                      <div className="text-xs sm:text-sm text-muted-foreground">
                        Ara Toplam: {formatCurrency(parseFloat(item.quantity) * parseFloat(item.unitCost))}
                      </div>
                    )}
                  </div>
                </Card>
              )
            })}
          </div>

          {/* Total */}
          <div className="flex items-center justify-between p-3 sm:p-4 bg-muted/50 rounded-lg mb-4 sm:mb-6">
            <span className="font-semibold text-sm sm:text-base">Toplam:</span>
            <span className="text-lg sm:text-2xl font-bold">{formatCurrency(totalAmount)}</span>
          </div>

          {/* Actions */}
          <div className="flex gap-2 sm:gap-3">
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isProcessing}
              className="flex-1 h-10 sm:h-11 text-sm"
            >
              İptal
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={isProcessing}
              className="h-10 sm:h-11 px-3 sm:px-4"
            >
              {isProcessing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Trash2 className="w-4 h-4" />
              )}
              <span className="hidden sm:inline ml-2">Sil</span>
            </Button>
            <Button onClick={handleSubmit} disabled={isProcessing} className="flex-1 h-10 sm:h-11 text-sm">
              {isProcessing ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  <span className="hidden sm:inline">Güncelleniyor...</span>
                  <span className="sm:hidden">...</span>
                </>
              ) : (
                "Güncelle"
              )}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  )
}
