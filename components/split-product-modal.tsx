"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { X, Loader2, AlertCircle, Plus, Trash2, Upload, Image as ImageIcon } from "lucide-react"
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
import { useProductsContext } from "@/contexts/products-context"
import { useProductSearchRanking } from "@/contexts/product-search-ranking-context"
import { Product } from "@/types"
import { useAuth } from "@/contexts/auth-context"
import { useToast } from "@/hooks/use-toast"
import { batchWrite } from "@/lib/firebase/db"
import { logProductSplit } from "@/lib/firebase/logs"
import { cn } from "@/lib/utils"
import { uploadProductImageToR2, validateProductImageFile } from "@/lib/utils/r2-upload"
import { doc, collection, serverTimestamp } from "firebase/firestore"
import { db } from "@/lib/firebase/config"
import { REORDER_STATS_SCHEMA_VERSION } from "@/lib/reorder/core"

interface SplitProductModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  preSelectedProductId?: string
}

interface SplitVariant {
  id: string
  weight: string
  quantity: string
  price: string
  name: string
  imageUrl: string
  isUploading?: boolean
}

interface AggregatedSplitVariant {
  weight: number
  quantity: number
  price: number
  name: string
  imageUrl: string
}

// Optional default image for loose (split) pet food products
const SPLIT_FOOD_DEFAULT_IMAGE = process.env.NEXT_PUBLIC_SPLIT_FOOD_IMAGE_URL || ""
const WEIGHT_MATCH_TOLERANCE = 0.01
const DEFAULT_SPLIT_PROFIT_MARGIN = 0.5

const normalizeWeight = (value: number) => Math.round(value * 1000) / 1000

const parseFormattedFloat = (value: string | number | null | undefined): number => {
  if (value === null || value === undefined) return NaN
  if (typeof value === "number") return value
  const normalized = value.toString().replace(",", ".").trim()
  return parseFloat(normalized)
}

const parseFormattedInt = (value: string | number | null | undefined): number => {
  if (value === null || value === undefined) return NaN
  if (typeof value === "number") return Math.floor(value)
  const normalized = value.toString().replace(",", ".").trim()
  return parseInt(normalized, 10)
}

const weightFromName = (name: string) => {
  const match = name.match(/(\d+(?:[.,]\d+)?)\s*kg/i)
  if (!match) return null

  const parsed = parseFloat(match[1].replace(",", "."))
  if (!Number.isFinite(parsed) || parsed <= 0) return null
  return normalizeWeight(parsed)
}

const normalizeNameForMatch = (name: string) =>
  name
    .toLowerCase()
    .replace(/(\d+(?:[.,]\d+)?)\s*kg/gi, (_match, n: string) => `${n.replace(",", ".")}kg`)
    .replace(/\s+/g, " ")
    .trim()

const stripWeightFromName = (name: string) =>
  name
    .replace(/\b\d+(?:[.,]\d+)?\s*kg\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim()

const getSplitWeightForMatch = (product: Product) =>
  normalizeWeight(product.weight && product.weight > 0 ? product.weight : (weightFromName(product.name) || 0))

const findExistingSplitChild = (
  products: Product[],
  parentProductId: string,
  weight: number,
  childName?: string
) => {
  const normalizedChildName = childName ? normalizeNameForMatch(childName) : ""

  const childByWeight = products.find(p =>
    p.parentProductId === parentProductId &&
    Math.abs(getSplitWeightForMatch(p) - weight) < WEIGHT_MATCH_TOLERANCE
  )

  if (childByWeight) return childByWeight

  if (!normalizedChildName) return undefined

  const childByParentName = products.find(p =>
    p.parentProductId === parentProductId &&
    normalizeNameForMatch(p.name) === normalizedChildName
  )

  if (childByParentName) return childByParentName

  return products.find(p =>
    normalizeNameForMatch(p.name) === normalizedChildName &&
    (!p.parentProductId || p.parentProductId === parentProductId)
  )
}

const calculateSplitChildCost = (parent: Product, childWeight: number, parentWeight: number) => {
  if (parentWeight <= 0) return 0
  return parent.averageCost * (childWeight / parentWeight)
}

const calculateSplitPriceSuggestion = (parent: Product, childWeight: number, parentWeight: number) => {
  if (childWeight <= 0 || parentWeight <= 0) return 0

  const proportionalPrice = parent.salePrice * (childWeight / parentWeight)
  const childCost = calculateSplitChildCost(parent, childWeight, parentWeight)

  if (proportionalPrice >= childCost || childCost <= 0) {
    return proportionalPrice
  }

  const parentCostPerKg = parent.averageCost / parentWeight
  const parentSalePriceAsKgPrice = parent.salePrice * childWeight
  const kgPriceMarkup = parentCostPerKg > 0
    ? (parent.salePrice - parentCostPerKg) / parentCostPerKg
    : 0

  if (parent.salePrice >= parentCostPerKg && kgPriceMarkup <= 4) {
    return parentSalePriceAsKgPrice
  }

  return childCost / (1 - DEFAULT_SPLIT_PROFIT_MARGIN)
}

const formatSuggestedPrice = (price: number) =>
  Number.isFinite(price) && price > 0 ? price.toFixed(2) : ""

export function SplitProductModal({ open, onOpenChange, preSelectedProductId }: SplitProductModalProps) {
  const [selectedParentId, setSelectedParentId] = useState<string>("")
  const [variants, setVariants] = useState<SplitVariant[]>([])
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [showSaveConfirm, setShowSaveConfirm] = useState(false)
  const [showCloseConfirm, setShowCloseConfirm] = useState(false)

  const { products, loading } = useProductsContext()
  const { salesRankByProductId } = useProductSearchRanking()
  const { user } = useAuth()
  const { toast } = useToast()

  // Sadece bölünebilir ürünler
  const splittableProducts = products.filter(
    (p) => (p.isSplittable === true || (p.weight && p.weight > 0)) && p.stock > 0 && !p.parentProductId
  )

  const selectedParent = splittableProducts.find((p) => p.id === selectedParentId)

  // Parent değiştiğinde veya modal açıldığında ilk varyantı sıfırla/hazırla
  useEffect(() => {
    if (selectedParent) {
      const parentBaseName = stripWeightFromName(selectedParent.name)
      // Varsayılan ilk varyant
      setVariants([{
        id: "1",
        weight: "",
        quantity: "",
        price: "",
        name: `Açık ${parentBaseName}`,
        imageUrl: getDefaultImage(selectedParent.category)
      }])
    } else {
      setVariants([])
    }
  }, [selectedParent])

  useEffect(() => {
    if (preSelectedProductId && open) {
      setSelectedParentId(preSelectedProductId)
    }
  }, [preSelectedProductId, open])

  // Kategoriye göre varsayılan resim
  const getDefaultImage = (category: string) => {
    if (category === "Kedi Maması" || category === "Köpek Maması") {
      return SPLIT_FOOD_DEFAULT_IMAGE
    }
    return "" // Varsayılan boş (parent resmi kullanılmak istenirse burası değiştirilebilir)
  }

  // Toplam ağırlığı hesapla
  const totalWeightUsed = variants.reduce((acc, variant) => {
    const w = parseFormattedFloat(variant.weight) || 0
    const q = parseFormattedFloat(variant.quantity) || 0
    return acc + (w * q)
  }, 0)

  const parentWeight = selectedParent?.weight || 0
  const remainingWeight = parentWeight - totalWeightUsed
  const isValid = Math.abs(remainingWeight) < 0.01 // Floating point tolerance

  const addVariant = () => {
    if (!selectedParent) return
    const parentBaseName = stripWeightFromName(selectedParent.name)
    setVariants([
      ...variants,
      {
        id: Math.random().toString(36).substr(2, 9),
        weight: "",
        quantity: "",
        price: "",
        name: `Açık ${parentBaseName}`,
        imageUrl: getDefaultImage(selectedParent.category)
      }
    ])
  }

  const removeVariant = (id: string) => {
    if (variants.length > 1) {
      setVariants(variants.filter(v => v.id !== id))
    }
  }

  const updateVariant = (id: string, field: keyof SplitVariant, value: string) => {
    setVariants(variants.map(v => {
      if (v.id === id) {
        const updated = { ...v, [field]: value }

        // Ağırlık değişince isim ve fiyat yeniden hesaplanır
        if (field === "weight" && selectedParent) {
          const w = parseFormattedFloat(value)
          const parentBaseName = stripWeightFromName(selectedParent.name)
          // İsmi otomatik formatla: "1kg Açık [ParentName]"
          if (!isNaN(w) && w > 0) {
            updated.name = `${w}kg Açık ${parentBaseName}`
          }

          // Fiyat önerisi
          if (!isNaN(w) && w > 0 && parentWeight > 0) {
            const normalizedWeight = normalizeWeight(w)
            const existingChild = findExistingSplitChild(products, selectedParent.id, normalizedWeight, updated.name)
            const suggestedPrice = existingChild?.salePrice ?? calculateSplitPriceSuggestion(selectedParent, normalizedWeight, parentWeight)
            updated.price = formatSuggestedPrice(suggestedPrice)
          }
        }
        return updated
      }
      return v
    }))
  }

  const handleVariantImageUpload = async (id: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (!user) {
      toast({
        title: "Oturum Hatası",
        description: "Resim yüklemek için tekrar giriş yapın.",
        variant: "destructive",
      })
      return
    }

    const validationError = validateProductImageFile(file)
    if (validationError) {
      toast({
        title: "Geçersiz Dosya",
        description: validationError,
        variant: "destructive",
      })
      return
    }

    setVariants(vars => vars.map(v => v.id === id ? { ...v, isUploading: true } : v))

    try {
      const token = await user.getIdToken()
      const data = await uploadProductImageToR2(file, token)

      setVariants(vars => vars.map(v => v.id === id ? { ...v, imageUrl: data.url, isUploading: false } : v))

      toast({
        title: "Başarılı",
        description: "Resim yüklendi",
      })

    } catch (error) {
      console.error("Upload error:", error)
      toast({
        title: "Hata",
        description: "Resim yüklenemedi",
        variant: "destructive",
      })
      setVariants(vars => vars.map(v => v.id === id ? { ...v, isUploading: false } : v))
    }
  }

  const handleSplit = async () => {
    if (!selectedParent || !user) return

    if (!isValid) {
      toast({
        title: "Hata",
        description: `Toplam ağırlık ${parentWeight}kg olmalıdır. Şu an: ${totalWeightUsed.toFixed(2)}kg`,
        variant: "destructive",
      })
      return
    }

    if (variants.some(v => !v.weight || !v.quantity || !v.price || !v.name)) {
      toast({
        title: "Hata",
        description: "Lütfen tüm zorunlu alanları doldurun",
        variant: "destructive",
      })
      return
    }

    setShowSaveConfirm(true)
  }

  const handleConfirmSplit = async () => {
    if (!selectedParent || !user) return

    setIsSubmitting(true)

    try {
      const batchOperations = []
      const createdChildrenLog = []

      const aggregatedVariantsMap = new Map<string, AggregatedSplitVariant>()

      for (const variant of variants) {
        const weight = normalizeWeight(parseFormattedFloat(variant.weight))
        const quantity = parseFormattedInt(variant.quantity)
        const price = parseFormattedFloat(variant.price)

        if (!Number.isFinite(weight) || weight <= 0 || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(price) || price < 0) {
          continue
        }

        const key = weight.toString()
        const current = aggregatedVariantsMap.get(key)

        if (current) {
          current.quantity += quantity
          current.price = price
          current.name = variant.name
          current.imageUrl = variant.imageUrl
        } else {
          aggregatedVariantsMap.set(key, {
            weight,
            quantity,
            price,
            name: variant.name,
            imageUrl: variant.imageUrl,
          })
        }
      }

      const aggregatedVariants = Array.from(aggregatedVariantsMap.values())

      if (aggregatedVariants.length === 0) {
        throw new Error("Geçerli varyant bulunamadı")
      }

      // Parent stoğu düş
      batchOperations.push({
        type: "update",
        collection: "products",
        id: selectedParent.id,
        data: {
          stock: selectedParent.stock - 1,
          ...(selectedParent.stock > 0 && selectedParent.stock - 1 <= 0
            ? { "reorderStats.stockoutAt": serverTimestamp() }
            : {}),
        },
      })

      // Child ürünleri oluştur veya güncelle
      for (const variant of aggregatedVariants) {
        const weight = variant.weight
        const quantity = variant.quantity
        const price = variant.price
        const childName = variant.name
        const childImage = variant.imageUrl || selectedParent.imageUrl || null

        const existingChild = findExistingSplitChild(products, selectedParent.id, weight, childName)

        const childUnitCost = calculateSplitChildCost(selectedParent, weight, parentWeight)

        if (existingChild) {
          batchOperations.push({
            type: "update",
            collection: "products",
            id: existingChild.id,
            data: {
              stock: existingChild.stock + quantity,
              averageCost: childUnitCost, // Maliyeti güncelle (güncel kur veya alış fiyatına göre)
              salePrice: price, // Fiyatı güncelle
              imageUrl: childImage, // Resmi güncelle
              // Eksik bilgileri tamamla
              parentProductId: selectedParent.id,
              weight: weight,
              unit: "adet" as const,
              ...(existingChild.stock <= 0 && existingChild.stock + quantity > 0
                ? { "reorderStats.stockoutAt": null }
                : {}),
            },
          })
          createdChildrenLog.push({ id: existingChild.id, name: childName, quantity, weight })
        } else {
          // Yeni ürün ID'si oluştur
          const newId = doc(collection(db, "products")).id

          const childProductData = {
            name: childName,
            barcode: selectedParent.barcode, // Parent barkodunu kullan (veya boş bırakılabilir, tercih meselesi)
            category: selectedParent.category,
            unit: "adet" as const,
            weight: weight,
            stock: quantity,
            minStockLevel: null,
            averageCost: childUnitCost,
            salePrice: price,
            imageUrl: childImage,
            supplierId: (selectedParent as any).supplierId || null,
            parentProductId: selectedParent.id,
            isSplittable: false,
            isArchived: false,
            createdBy: user.uid,
            createdAt: serverTimestamp(),
            reorderStats: {
              schemaVersion: REORDER_STATS_SCHEMA_VERSION,
              days: {},
              stockoutAt: quantity <= 0 ? serverTimestamp() : null,
            },
          }

          batchOperations.push({
            type: "set",
            collection: "products",
            id: newId,
            data: childProductData
          })

          createdChildrenLog.push({ id: newId, name: childName, quantity, weight })
        }
      }

      // Batch'i çalıştır
      if (batchOperations.length > 0) {
        await batchWrite(batchOperations as any)
      }

      // Log
      await logProductSplit(
        selectedParent.id,
        selectedParent.name,
        createdChildrenLog,
        user.uid
      )

      toast({
        title: "Başarılı",
        description: `${selectedParent.name} başarıyla bölündü.`,
      })

      onOpenChange(false)
      resetForm()

    } catch (error: any) {
      console.error("Ürün bölme hatası:", error)
      toast({
        title: "Hata",
        description: error.message || "Ürün bölünemedi",
        variant: "destructive",
      })
    } finally {
      setIsSubmitting(false)
      setShowSaveConfirm(false)
    }
  }

  const resetForm = () => {
    setSelectedParentId("")
    setVariants([])
  }

  const handleClose = () => {
    // Check if dirty (more than just one default variant or modified default variant)
    // Simple check: if there is a selected parent, and we have typed something
    if (selectedParentId && variants.some(v => v.weight || v.quantity || v.price)) {
      setShowCloseConfirm(true)
    } else {
      onOpenChange(false)
      resetForm()
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <Card className="w-full max-w-3xl bg-card border border-border max-h-[90vh] overflow-y-auto">
        <div className="p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-bold text-foreground">Toptan Ürün Böl</h2>
            <button
              onClick={handleClose}
              className="text-muted-foreground hover:text-foreground"
              disabled={isSubmitting}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {!selectedParentId || !selectedParent ? (
            <div className="mb-4">
              <Label htmlFor="parent">Ana Ürün (Toptan) Seçin</Label>
              <SearchableSelect
                value={selectedParentId}
                onValueChange={setSelectedParentId}
                disabled={!!preSelectedProductId}
                options={splittableProducts.map((product) => ({
                  value: product.id,
                  label: `${product.name} (${product.weight}kg) - Stok: ${product.stock}`,
                  searchText: [product.name, product.barcode, product.category, product.weight].filter(Boolean).join(" "),
                  meta: { barcode: product.barcode || null },
                }))}
                placeholder="Bölünecek ürünü seçin..."
                searchPlaceholder="İsim, kategori veya barkod ara..."
                emptyText="Bölünecek ürün bulunamadı"
                className="mt-2"
                businessRankByValue={salesRankByProductId}
                exactMatchMetaKey="barcode"
              />
            </div>
          ) : (
            <>
              {/* Parent Info */}
              <div className="mb-6 p-4 bg-muted/50 rounded-lg border border-border">
                <div className="flex justify-between items-start">
                  <div>
                    <h3 className="font-semibold text-foreground text-lg">{selectedParent.name}</h3>
                    <p className="text-sm text-muted-foreground">Kalan Stok: {selectedParent.stock}</p>
                    <p className="text-sm text-muted-foreground">Kategori: {selectedParent.category}</p>
                  </div>
                  <div className="text-right">
                    <div className="text-2xl font-bold tracking-tight">
                      {selectedParent.weight} <span className="text-sm font-normal text-muted-foreground">kg</span>
                    </div>
                    <p className="text-xs text-muted-foreground">Toplam Ağırlık</p>
                  </div>
                </div>
              </div>

              {/* Variants List */}
              <div className="space-y-6 mb-6">
                <div className="flex items-center justify-between">
                  <Label className="text-base font-semibold">Bölünecek Parçalar (Varyantlar)</Label>
                  <Button variant="outline" size="sm" onClick={addVariant} disabled={isSubmitting}>
                    <Plus className="w-4 h-4 mr-2" /> Varyant Ekle
                  </Button>
                </div>

                <div className="space-y-4">
                  {variants.map((variant, index) => (
                    <div key={variant.id} className="p-4 rounded-lg border border-border bg-card/50 space-y-4 relative group">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="absolute top-2 right-2 text-destructive hover:text-destructive hover:bg-destructive/10 opacity-100 sm:opacity-0 group-hover:opacity-100 transition-opacity"
                        onClick={() => removeVariant(variant.id)}
                        disabled={variants.length === 1}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>

                      <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                        {/* Ağırlık - Adet - Fiyat */}
                        <div className="md:col-span-3 space-y-1">
                          <Label className="text-xs">Ağırlık (kg)</Label>
                          <Input
                            type="number"
                            placeholder="0.5"
                            value={variant.weight}
                            onChange={(e) => updateVariant(variant.id, "weight", e.target.value)}
                          />
                        </div>
                        <div className="md:col-span-3 space-y-1">
                          <Label className="text-xs">Adet</Label>
                          <Input
                            type="number"
                            placeholder="4"
                            value={variant.quantity}
                            onChange={(e) => updateVariant(variant.id, "quantity", e.target.value)}
                          />
                        </div>
                        <div className="md:col-span-3 space-y-1">
                          <Label className="text-xs">Satış Fiyatı (TL)</Label>
                          <Input
                            type="number"
                            placeholder="0.00"
                            value={variant.price}
                            onChange={(e) => updateVariant(variant.id, "price", e.target.value)}
                          />
                        </div>

                        {/* Boşluk for delete button alignment on desktop */}
                        <div className="md:col-span-3"></div>

                        {/* Ürün İsmi */}
                        <div className="md:col-span-6 space-y-1">
                          <Label className="text-xs">Ürün Adı</Label>
                          <Input
                            value={variant.name}
                            onChange={(e) => updateVariant(variant.id, "name", e.target.value)}
                            placeholder="Örn: 0.5kg Açık Mama"
                          />
                        </div>

                        {/* Fotoğraf Yükleme */}
                        <div className="md:col-span-6 space-y-1">
                          <Label className="text-xs">Ürün Görseli</Label>
                          <div className="flex items-center gap-3">
                            {variant.imageUrl ? (
                              <div className="relative w-10 h-10 shrink-0">
                                <img
                                  src={variant.imageUrl}
                                  alt="Görsel"
                                  className="w-full h-full object-cover rounded border"
                                  referrerPolicy="no-referrer"
                                />
                                <button
                                  onClick={() => updateVariant(variant.id, "imageUrl", "")}
                                  className="absolute -top-1 -right-1 bg-red-500 text-white rounded-full p-0.5 hover:bg-red-600"
                                  title="Resmi Kaldır"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            ) : (
                              <div className="w-10 h-10 bg-muted rounded border flex items-center justify-center text-muted-foreground">
                                <ImageIcon className="w-5 h-5" />
                              </div>
                            )}

                            <div className="flex-1">
                              <label className="cursor-pointer inline-flex items-center gap-2 text-xs text-primary hover:underline">
                                {variant.isUploading ? (
                                  <>
                                    <Loader2 className="w-3 h-3 animate-spin" /> Yükleniyor...
                                  </>
                                ) : (
                                  <>
                                    <Upload className="w-3 h-3" />
                                    {variant.imageUrl ? "Resmi Değiştir" : "Resim Yükle"}
                                    <input
                                      type="file"
                                      className="hidden"
                                      accept="image/*"
                                      onChange={(e) => handleVariantImageUpload(variant.id, e)}
                                    />
                                  </>
                                )}
                              </label>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Progress / Status */}
              <div className={cn(
                "mb-6 p-4 rounded-lg border flex justify-between items-center transition-colors",
                isValid
                  ? "bg-green-500/10 border-green-500/20"
                  : "bg-yellow-500/10 border-yellow-500/20"
              )}>
                <div>
                  <p className={cn("text-sm font-medium", isValid ? "text-green-600" : "text-yellow-600")}>
                    {isValid ? "Toplam Ağırlık Eşleşiyor" : "Ağırlık Eşleşmiyor"}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Hedef: {parentWeight}kg • Kullanılan: {totalWeightUsed.toFixed(3)}kg • Fark: {remainingWeight.toFixed(3)}kg
                  </p>
                </div>
                {isValid && (
                  <div className="bg-green-500 text-white text-xs px-2 py-1 rounded-full font-bold">
                    OK
                  </div>
                )}
              </div>

              <div className="flex gap-3">
                <Button
                  onClick={handleClose}
                  variant="outline"
                  className="flex-1 border-border text-foreground hover:bg-muted"
                  disabled={isSubmitting}
                >
                  İptal
                </Button>
                <Button
                  onClick={handleSplit}
                  className="flex-1 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold"
                  disabled={isSubmitting || !isValid}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      İşleniyor...
                    </>
                  ) : (
                    "Bölmeyi Onayla"
                  )}
                </Button>
              </div>
            </>
          )}

        </div>
      </Card>


      {/* Save Confirmation Dialog */}
      <AlertDialog open={showSaveConfirm} onOpenChange={setShowSaveConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Bölme İşlemini Onayla</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-4 text-sm text-muted-foreground">
                <p>
                  <strong>{selectedParent?.name}</strong> ürününden 1 adet (Tüm çuval/paket) stoktan düşülecek.
                </p>

                <div className="bg-muted p-3 rounded-md text-foreground text-sm">
                  <p className="font-medium mb-2">Oluşturulacak/Güncellenecek Ürünler:</p>
                  <ul className="list-disc list-inside space-y-1">
                    {variants.map((v, i) => (
                      <li key={i}>
                        {v.quantity} adet x <strong>{v.name}</strong> ({v.weight}kg) - {v.price} TL
                      </li>
                    ))}
                  </ul>
                </div>

                <p className="text-sm text-muted-foreground">
                  Bu işlem geri alınamaz (stokları manuel düzeltmeniz gerekir).
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isSubmitting}>Vazgeç</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault()
                handleConfirmSplit()
              }}
              className="bg-primary text-primary-foreground hover:bg-primary/90"
              disabled={isSubmitting}
            >
              {isSubmitting ? "İşleniyor..." : "Onayla ve Böl"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Close Confirmation Dialog */}
      <AlertDialog open={showCloseConfirm} onOpenChange={setShowCloseConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-destructive">
              <AlertCircle className="w-5 h-5" />
              Değişiklikler Kaybolacak
            </AlertDialogTitle>
            <AlertDialogDescription>
              Tanımladığınız varyantlar kaydedilmedi. Çıkarsanız tüm veriler silinecek.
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
