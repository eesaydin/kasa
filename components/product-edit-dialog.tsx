"use client"

import React, { useState, useEffect } from "react"
import { Loader2, Shuffle, Calculator } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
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
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import { Product } from "@/types"
import { useAuth } from "@/contexts/auth-context"
import { useToast } from "@/hooks/use-toast"
import { addProduct, updateProduct } from "@/hooks/use-products"
import { logProductUpdate } from "@/lib/firebase/logs"
import { uploadProductImageToR2, validateProductImageFile } from "@/lib/utils/r2-upload"
import { ProductImage } from "@/components/product-image"

const IMAGE_OVERLAY_MAX_LENGTH = 48

interface ProductEditDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    editingProduct: Product | null
}

export function ProductEditDialog({ open, onOpenChange, editingProduct }: ProductEditDialogProps) {
    const { user } = useAuth()
    const { toast } = useToast()

    const [isSubmitting, setIsSubmitting] = useState(false)
    const [uploadingImage, setUploadingImage] = useState(false)
    const [showSaveConfirm, setShowSaveConfirm] = useState(false)
    const [showCloseConfirm, setShowCloseConfirm] = useState(false)

    // Fiyat önerisi state'leri
    const [showPriceSuggestion, setShowPriceSuggestion] = useState(false)
    const [estimatedCost, setEstimatedCost] = useState("")
    const [profitMargin, setProfitMargin] = useState("50")
    const [suggestedPrice, setSuggestedPrice] = useState<number | null>(null)
    const [showCalculationDetails, setShowCalculationDetails] = useState(false)

    const [formData, setFormData] = useState({
        name: "",
        barcode: "",
        category: "",
        unit: "adet" as "kg" | "adet" | "paket",
        weight: "",
        minStockLevel: "",
        averageCost: "0",
        salePrice: "",
        isSplittable: false,
        imageUrl: "",
        imageOverlayEnabled: false,
        imageOverlayText: "",
    })

    // Reset form when editingProduct changes or dialog opens
    useEffect(() => {
        if (editingProduct) {
            setFormData({
                name: editingProduct.name,
                barcode: editingProduct.barcode || "",
                category: editingProduct.category,
                unit: editingProduct.unit,
                weight: editingProduct.weight?.toString() || "",
                minStockLevel: editingProduct.minStockLevel?.toString() || "",
                averageCost: editingProduct.averageCost.toString(),
                salePrice: editingProduct.salePrice.toString(),
                isSplittable: editingProduct.isSplittable || false,
                imageUrl: editingProduct.imageUrl || "",
                imageOverlayEnabled: editingProduct.imageOverlayEnabled || false,
                imageOverlayText: editingProduct.imageOverlayText || "",
            })
        } else {
            setFormData({
                name: "",
                barcode: "",
                category: "",
                unit: "adet",
                weight: "",
                minStockLevel: "",
                averageCost: "0",
                salePrice: "",
                isSplittable: false,
                imageUrl: "",
                imageOverlayEnabled: false,
                imageOverlayText: "",
            })
        }

        resetPriceSuggestion()
        setShowSaveConfirm(false)
        setShowCloseConfirm(false)
    }, [editingProduct, open])

    const resetPriceSuggestion = () => {
        setEstimatedCost("")
        setProfitMargin("50")
        setSuggestedPrice(null)
        setShowCalculationDetails(false)
        setShowPriceSuggestion(false)
    }

    const generateRandomBarcode = () => {
        let barcode = ""
        for (let i = 0; i < 12; i++) {
            barcode += Math.floor(Math.random() * 10)
        }
        let sum = 0
        for (let i = 0; i < 12; i++) {
            const digit = parseInt(barcode[i])
            sum += i % 2 === 0 ? digit : digit * 3
        }
        const checkDigit = (10 - (sum % 10)) % 10
        setFormData({ ...formData, barcode: barcode + checkDigit })
    }

    const calculatePriceSuggestion = () => {
        const cost = parseFloat(estimatedCost)
        const margin = parseFloat(profitMargin)

        if (isNaN(cost) || cost <= 0) {
            toast({
                title: "Hata",
                description: "Lütfen geçerli bir tedarik fiyatı girin",
                variant: "destructive",
            })
            return
        }

        if (isNaN(margin) || margin < 0 || margin >= 100) {
            toast({
                title: "Hata",
                description: "Kar marjı 0 ile 99.99 arasında olmalıdır",
                variant: "destructive",
            })
            return
        }

        const calculatedPrice = cost / (1 - margin / 100)
        setSuggestedPrice(calculatedPrice)
        setShowCalculationDetails(false)
    }

    const applySuggestedPrice = () => {
        if (suggestedPrice !== null) {
            setFormData({ ...formData, salePrice: suggestedPrice.toFixed(2) })
            toast({
                title: "Başarılı",
                description: `Satış fiyatı ₺${suggestedPrice.toFixed(2)} olarak ayarlandı`,
            })
        }
    }

    const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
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

        setUploadingImage(true)

        try {
            const token = await user.getIdToken()
            const data = await uploadProductImageToR2(file, token)
            setFormData((prev) => ({ ...prev, imageUrl: data.url }))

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
        } finally {
            setUploadingImage(false)
        }
    }

    const handleClose = () => {
        // Check if dirty
        let isDirty = false
        if (editingProduct) {
            // Edit mode: compare with original
            isDirty = (
                formData.name !== editingProduct.name ||
                formData.barcode !== (editingProduct.barcode || "") ||
                formData.category !== editingProduct.category ||
                formData.salePrice !== editingProduct.salePrice.toString() ||
                formData.minStockLevel !== (editingProduct.minStockLevel?.toString() || "") ||
                formData.imageUrl !== (editingProduct.imageUrl || "") ||
                formData.imageOverlayEnabled !== (editingProduct.imageOverlayEnabled || false) ||
                formData.imageOverlayText !== (editingProduct.imageOverlayText || "")
            )
        } else {
            // Create mode: check if any field is filled
            isDirty = (
                formData.name !== "" ||
                formData.barcode !== "" ||
                formData.category !== "" ||
                formData.salePrice !== "" ||
                formData.imageUrl !== "" ||
                formData.imageOverlayEnabled ||
                formData.imageOverlayText !== ""
            )
        }

        if (isDirty) {
            setShowCloseConfirm(true)
        } else {
            onOpenChange(false)
        }
    }

    const handleConfirmSave = async () => {
        if (!user) return
        setIsSubmitting(true)

        try {
            const imageOverlayText = formData.imageOverlayText.trim()
            const productData = {
                name: formData.name,
                barcode: formData.barcode || null,
                category: formData.category,
                unit: "adet" as const,
                weight: formData.isSplittable && formData.weight ? parseFloat(formData.weight) : null,
                stock: editingProduct ? editingProduct.stock : 0,
                minStockLevel: formData.minStockLevel ? parseInt(formData.minStockLevel) : null,
                averageCost: editingProduct ? editingProduct.averageCost : 0,
                salePrice: parseFloat(formData.salePrice),
                imageUrl: formData.imageUrl || null,
                imageOverlayEnabled: formData.imageOverlayEnabled && imageOverlayText.length > 0,
                imageOverlayText: imageOverlayText || null,
                parentProductId: editingProduct ? editingProduct.parentProductId : null,
                isSplittable: formData.isSplittable,
                supplierId: null,
                supplierName: null,
                lastPurchaseDate: editingProduct ? editingProduct.lastPurchaseDate : null,
                lastPurchaseSupplierId: editingProduct ? editingProduct.lastPurchaseSupplierId : null,
                totalPurchaseCount: editingProduct ? editingProduct.totalPurchaseCount : 0,
                isArchived: false,
                createdBy: editingProduct ? editingProduct.createdBy : user.uid,
            }

            if (editingProduct) {
                await updateProduct(editingProduct.id, {
                    name: productData.name,
                    barcode: productData.barcode,
                    category: productData.category,
                    unit: "adet",
                    weight: productData.weight,
                    minStockLevel: productData.minStockLevel,
                    salePrice: productData.salePrice,
                    isSplittable: productData.isSplittable,
                    imageUrl: productData.imageUrl,
                    imageOverlayEnabled: productData.imageOverlayEnabled,
                    imageOverlayText: productData.imageOverlayText,
                })
                // Log update
                await logProductUpdate(
                    editingProduct.id,
                    editingProduct.name,
                    editingProduct,
                    { ...editingProduct, ...productData }, // Merge to have full new object structure
                    user.uid
                )

                toast({
                    title: "Başarılı",
                    description: "Ürün güncellendi",
                })
            } else {
                await addProduct(productData as any)
                toast({
                    title: "Başarılı",
                    description: "Ürün eklendi. Stok eklemek için Satın Alma sayfasını kullanın.",
                })
            }

            onOpenChange(false)
        } catch (error: any) {
            console.error("Ürün kaydetme hatası:", error)
            toast({
                title: "Hata",
                description: error.message || "Ürün kaydedilemedi",
                variant: "destructive",
            })
        } finally {
            setIsSubmitting(false)
            setShowSaveConfirm(false)
        }
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()

        if (!user) {
            toast({
                title: "Hata",
                description: "Kullanıcı bilgisi bulunamadı",
                variant: "destructive",
            })
            return
        }

        if (!formData.name || !formData.category || !formData.salePrice) {
            toast({
                title: "Hata",
                description: "Lütfen tüm zorunlu alanları doldurun",
                variant: "destructive",
            })
            return
        }

        if (formData.isSplittable && !formData.weight) {
            toast({
                title: "Hata",
                description: "Bölünebilir ürünler için ağırlık girmelisiniz",
                variant: "destructive",
            })
            return
        }

        if (formData.imageOverlayEnabled && !formData.imageOverlayText.trim()) {
            toast({
                title: "Hata",
                description: "Fotoğraf üzeri yazı için metin girin veya tiki kaldırın",
                variant: "destructive",
            })
            return
        }

        setShowSaveConfirm(true)
    }

    return (
        <>
            <Dialog open={open} onOpenChange={onOpenChange}>
                <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>{editingProduct ? "Ürün Düzenle" : "Yeni Ürün Ekle"}</DialogTitle>
                        <DialogDescription>
                            Ürün bilgilerini girin. * ile işaretli alanlar zorunludur.
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={handleSubmit} className="space-y-4">
                        {/* Temel Bilgiler */}
                        <Card>
                            <CardHeader className="pb-2">
                                <CardTitle className="text-base">Temel Bilgiler</CardTitle>
                            </CardHeader>
                            <CardContent className="pt-3">
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="col-span-2">
                                        <Label htmlFor="dialog-name">Ürün Adı *</Label>
                                        <Input
                                            id="dialog-name"
                                            value={formData.name}
                                            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                            placeholder="Royal Canin 10kg Mama"
                                            required
                                        />
                                    </div>

                                    <div className="col-span-2">
                                        <Label htmlFor="dialog-barcode">Barkod</Label>
                                        <div className="flex gap-2">
                                            <Input
                                                id="dialog-barcode"
                                                value={formData.barcode}
                                                onChange={(e) => setFormData({ ...formData, barcode: e.target.value })}
                                                onKeyDown={(e) => {
                                                    if (e.key === "Enter") {
                                                        e.preventDefault()
                                                    }
                                                }}
                                                placeholder="123456789"
                                                className="flex-1"
                                            />
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="icon"
                                                onClick={generateRandomBarcode}
                                                title="Rastgele Barkod Oluştur"
                                            >
                                                <Shuffle className="w-4 h-4" />
                                            </Button>
                                        </div>
                                    </div>

                                    <div className="col-span-2">
                                        <Label htmlFor="dialog-category">Kategori *</Label>
                                        <Select
                                            value={formData.category}
                                            onValueChange={(value) => setFormData({ ...formData, category: value })}
                                        >
                                            <SelectTrigger id="dialog-category">
                                                <SelectValue placeholder="Kategori seçin" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="Kedi Maması">Kedi Maması</SelectItem>
                                                <SelectItem value="Köpek Maması">Köpek Maması</SelectItem>
                                                <SelectItem value="Kum">Kum</SelectItem>
                                                <SelectItem value="Aksesuar">Aksesuar</SelectItem>
                                                <SelectItem value="Oyuncak">Oyuncak</SelectItem>
                                                <SelectItem value="Bakım">Bakım</SelectItem>
                                                <SelectItem value="Diğer">Diğer</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>

                                    <div className="col-span-2 flex items-center space-x-2 p-3 bg-muted rounded-lg">
                                        <input
                                            type="checkbox"
                                            id="dialog-isSplittable"
                                            checked={formData.isSplittable}
                                            onChange={(e) => setFormData({
                                                ...formData,
                                                isSplittable: e.target.checked,
                                                weight: e.target.checked ? formData.weight : ""
                                            })}
                                            className="w-4 h-4 text-primary bg-background border-border rounded focus:ring-primary"
                                        />
                                        <Label htmlFor="dialog-isSplittable" className="cursor-pointer font-normal">
                                            Bu ürün bölünebilir mi? (Toptan ürünler için)
                                        </Label>
                                    </div>

                                    {formData.isSplittable && (
                                        <div className="col-span-2">
                                            <Label htmlFor="dialog-weight">Ağırlık (kg) *</Label>
                                            <Input
                                                id="dialog-weight"
                                                type="number"
                                                inputMode="decimal"
                                                step="0.1"
                                                value={formData.weight}
                                                onChange={(e) => setFormData({ ...formData, weight: e.target.value })}
                                                placeholder="10"
                                                required={formData.isSplittable}
                                            />
                                        </div>
                                    )}
                                </div>
                            </CardContent>
                        </Card>

                        {/* Ürün Resmi */}
                        <Card>
                            <CardHeader className="pb-2">
                                <CardTitle className="text-base">Ürün Resmi</CardTitle>
                            </CardHeader>
                            <CardContent className="pt-3">
                                <div className="space-y-3">
                                    <div>
                                        <Label htmlFor="dialog-productImage">Resim Yükle</Label>
                                        <Input
                                            id="dialog-productImage"
                                            type="file"
                                            accept="image/*"
                                            onChange={handleImageUpload}
                                            disabled={uploadingImage}
                                            className="cursor-pointer"
                                        />
                                    </div>
                                    {uploadingImage && (
                                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                            <Loader2 className="w-4 h-4 animate-spin" />
                                            <span>Resim yükleniyor...</span>
                                        </div>
                                    )}
                                    <div className="space-y-3 rounded-lg border border-border bg-muted/40 p-3">
                                        <div className="flex items-center gap-2">
                                            <input
                                                type="checkbox"
                                                id="dialog-imageOverlayEnabled"
                                                checked={formData.imageOverlayEnabled}
                                                onChange={(e) => setFormData({ ...formData, imageOverlayEnabled: e.target.checked })}
                                                className="w-4 h-4 text-primary bg-background border-border rounded focus:ring-primary"
                                            />
                                            <Label htmlFor="dialog-imageOverlayEnabled" className="cursor-pointer font-normal">
                                                Fotoğraf üzerine yazı
                                            </Label>
                                        </div>
                                        <div>
                                            <Label htmlFor="dialog-imageOverlayText" className="text-xs">Yazı</Label>
                                            <Textarea
                                                id="dialog-imageOverlayText"
                                                value={formData.imageOverlayText}
                                                onChange={(e) => setFormData({ ...formData, imageOverlayText: e.target.value })}
                                                placeholder={"Örn: YENİ\nKAMPANYA"}
                                                maxLength={IMAGE_OVERLAY_MAX_LENGTH}
                                                disabled={!formData.imageOverlayEnabled}
                                                rows={2}
                                                className="mt-1 min-h-[64px] resize-none"
                                            />
                                            <p className="mt-1 text-right text-[11px] text-muted-foreground">
                                                {formData.imageOverlayText.length}/{IMAGE_OVERLAY_MAX_LENGTH}
                                            </p>
                                        </div>
                                    </div>
                                    {formData.imageUrl && (
                                        <div className="relative inline-block">
                                            <ProductImage
                                                product={{
                                                    name: formData.name || "Ürün görseli",
                                                    imageUrl: formData.imageUrl,
                                                    imageOverlayEnabled: formData.imageOverlayEnabled,
                                                    imageOverlayText: formData.imageOverlayText,
                                                }}
                                                className="h-40 w-40 rounded-lg border border-border sm:h-48 sm:w-48"
                                                overlaySize="md"
                                            />
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="destructive"
                                                className="absolute top-2 right-2"
                                                onClick={() => setFormData({ ...formData, imageUrl: "" })}
                                            >
                                                Kaldır
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            </CardContent>
                        </Card>

                        {/* Stok ve Fiyatlandırma */}
                        <Card>
                            <CardHeader className="pb-2">
                                <CardTitle className="text-base">Fiyatlandırma</CardTitle>
                            </CardHeader>
                            <CardContent className="pt-3">
                                <div className="space-y-4">
                                    <div>
                                        <Label htmlFor="dialog-minStockLevel">Minimum Stok Seviyesi</Label>
                                        <Input
                                            id="dialog-minStockLevel"
                                            type="number"
                                            value={formData.minStockLevel}
                                            onChange={(e) => setFormData({ ...formData, minStockLevel: e.target.value })}
                                            placeholder="5"
                                        />
                                    </div>

                                    <div>
                                        <Label htmlFor="dialog-salePrice">Satış Fiyatı *</Label>
                                        <Input
                                            id="dialog-salePrice"
                                            type="number"
                                            step="0.01"
                                            value={formData.salePrice}
                                            onChange={(e) => setFormData({ ...formData, salePrice: e.target.value })}
                                            placeholder="0.00"
                                            required
                                        />

                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() => setShowPriceSuggestion(!showPriceSuggestion)}
                                            className="mt-2 w-full"
                                        >
                                            <Calculator className="w-4 h-4 mr-2" />
                                            {showPriceSuggestion ? "Fiyat Önerisni Gizle" : "Fiyat Önerisi Al"}
                                        </Button>

                                        {showPriceSuggestion && (
                                            <div className="mt-3 p-4 bg-muted rounded-lg border border-border space-y-3">
                                                <div className="grid grid-cols-2 gap-3">
                                                    <div>
                                                        <Label htmlFor="dialog-estimatedCost" className="text-xs">Tedarik Fiyatı (₺)</Label>
                                                        <Input
                                                            id="dialog-estimatedCost"
                                                            type="number"
                                                            step="0.01"
                                                            value={estimatedCost}
                                                            onChange={(e) => setEstimatedCost(e.target.value)}
                                                            className="mt-1"
                                                        />
                                                    </div>
                                                    <div>
                                                        <Label htmlFor="dialog-profitMargin" className="text-xs">Kar Marjı (%)</Label>
                                                        <Input
                                                            id="dialog-profitMargin"
                                                            type="number"
                                                            value={profitMargin}
                                                            onChange={(e) => setProfitMargin(e.target.value)}
                                                            className="mt-1"
                                                        />
                                                    </div>
                                                </div>

                                                <Button
                                                    type="button"
                                                    onClick={calculatePriceSuggestion}
                                                    className="w-full"
                                                    size="sm"
                                                >
                                                    Hesapla
                                                </Button>

                                                {suggestedPrice !== null && (
                                                    <div className="space-y-3">
                                                        <Card className="border-primary/50 bg-primary/5">
                                                            <CardContent className="pt-4 pb-3">
                                                                <p className="text-sm font-medium text-muted-foreground mb-1">Önerilen Satış Fiyatı</p>
                                                                <p className="text-3xl font-bold text-primary">₺{suggestedPrice.toFixed(2)}</p>
                                                                <div className="flex gap-4 mt-3 pt-3 border-t border-primary/20">
                                                                    <div className="flex-1">
                                                                        <p className="text-[10px] text-muted-foreground uppercase">Kar Marjı</p>
                                                                        <p className="text-sm font-semibold">%{profitMargin}</p>
                                                                    </div>
                                                                    <div className="flex-1">
                                                                        <p className="text-[10px] text-muted-foreground uppercase">Kar</p>
                                                                        <p className="text-sm font-semibold text-green-600">₺{(suggestedPrice - parseFloat(estimatedCost)).toFixed(2)}</p>
                                                                    </div>
                                                                </div>
                                                            </CardContent>
                                                        </Card>
                                                        <Button
                                                            type="button"
                                                            onClick={applySuggestedPrice}
                                                            variant="default"
                                                            className="w-full"
                                                        >
                                                            Bu Fiyatı Kullan
                                                        </Button>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </CardContent>
                        </Card>

                        <div className="flex gap-2 pt-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={handleClose}
                                disabled={isSubmitting}
                                className="flex-1"
                            >
                                İptal
                            </Button>
                            <Button type="submit" disabled={isSubmitting} className="flex-1">
                                {isSubmitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : (editingProduct ? "Güncelle" : "Ekle")}
                            </Button>
                        </div>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Save Confirm */}
            <AlertDialog open={showSaveConfirm} onOpenChange={setShowSaveConfirm}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{editingProduct ? "Güncellemeyi Onayla" : "Yeni Ürünü Onayla"}</AlertDialogTitle>
                        <AlertDialogDescription asChild>
                            <div className="text-sm text-muted-foreground">
                                {editingProduct ? (
                                    <span>
                                        <strong>{formData.name}</strong> ürünü güncellenecektir.
                                    </span>
                                ) : (
                                    <span>
                                        <strong>{formData.name}</strong> adlı yeni ürün <strong>₺{formData.salePrice}</strong> satış fiyatıyla eklenecektir.
                                    </span>
                                )}
                            </div>
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={isSubmitting}>İptal</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={(e) => {
                                e.preventDefault()
                                handleConfirmSave()
                            }}
                            disabled={isSubmitting}
                            className="bg-primary text-primary-foreground"
                        >
                            {isSubmitting ? "Kaydediliyor..." : "Onayla ve Kaydet"}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Close Confirm */}
            <AlertDialog open={showCloseConfirm} onOpenChange={setShowCloseConfirm}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Değişiklikleri Kaydetmeden Çık?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Girdiğiniz bilgiler kaydedilmedi. Çıkarsanız tüm değişiklikler silinecektir.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Vazgeç</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={() => {
                                setShowCloseConfirm(false)
                                onOpenChange(false)
                            }}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        >
                            Değişiklikleri Sil ve Çık
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    )
}
