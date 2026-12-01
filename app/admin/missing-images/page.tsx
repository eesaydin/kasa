"use client"

import { useState, useMemo, useCallback, useRef } from "react"
import { useAuth } from "@/contexts/auth-context"
import { useProductsContext } from "@/contexts/products-context"
import { useProductSearchRanking } from "@/contexts/product-search-ranking-context"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { useToast } from "@/hooks/use-toast"
import { batchWrite } from "@/lib/firebase/db"
import { Product } from "@/types"
import { searchProducts } from "@/lib/search"
import {
    Loader2,
    CheckCircle,
    AlertTriangle,
    Search,
    Play,
    X,
    ImageIcon,
    ScanSearch,
    CircleDashed,
    ImageOff,
    CircleAlert,
    Filter,
} from "lucide-react"
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"

type ImageStatus = "unchecked" | "loading" | "ok" | "broken"
type FilterMode = "problems" | "no-image" | "broken" | "all"

export default function MissingImagesPage() {
    const { userProfile } = useAuth()
    const { products } = useProductsContext()
    const { salesRankByProductId } = useProductSearchRanking()
    const { toast } = useToast()

    const [searchTerm, setSearchTerm] = useState("")
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
    const [newImageUrl, setNewImageUrl] = useState("")
    const [isUpdating, setIsUpdating] = useState(false)
    const [showConfirmDialog, setShowConfirmDialog] = useState(false)
    const [result, setResult] = useState<{ updated: number } | null>(null)
    const [filterMode, setFilterMode] = useState<FilterMode>("problems")

    // 404 tarama state
    const [imageStatuses, setImageStatuses] = useState<Map<string, ImageStatus>>(new Map())
    const [isScanning, setIsScanning] = useState(false)
    const [scanProgress, setScanProgress] = useState({ checked: 0, total: 0 })
    const abortRef = useRef(false)

    const isAdmin = userProfile?.role === "admin"

    // Arşivlenmemiş tüm ürünler
    const activeProducts = useMemo(() => {
        return products.filter(p => !p.isArchived)
    }, [products])

    // İstatistikler
    const stats = useMemo(() => {
        const total = activeProducts.length
        const noImage = activeProducts.filter(p => !p.imageUrl).length
        const withImage = total - noImage
        const broken = Array.from(imageStatuses.entries()).filter(([, s]) => s === "broken").length
        return { total, noImage, withImage, broken }
    }, [activeProducts, imageStatuses])

    // Filtrelenmiş ürünler
    const filteredProducts = useMemo(() => {
        let filtered = activeProducts

        // Filtre moduna göre
        switch (filterMode) {
            case "no-image":
                filtered = filtered.filter(p => !p.imageUrl)
                break
            case "broken":
                filtered = filtered.filter(p => {
                    const status = imageStatuses.get(p.id)
                    return status === "broken"
                })
                break
            case "problems":
                filtered = filtered.filter(p => {
                    if (!p.imageUrl) return true
                    const status = imageStatuses.get(p.id)
                    return status === "broken"
                })
                break
            case "all":
                // hepsini göster
                break
        }

        filtered = searchProducts(filtered, searchTerm, {
            mode: "admin",
            includeInactive: true,
            salesRankByProductId,
        })

        // Kategoriye göre grupla ve sırala
        if (searchTerm) return filtered

        return filtered.sort((a, b) => {
            const catCompare = (a.category || "").localeCompare(b.category || "", "tr")
            if (catCompare !== 0) return catCompare
            return a.name.localeCompare(b.name, "tr")
        })
    }, [activeProducts, searchTerm, filterMode, imageStatuses, salesRankByProductId])

    // Parent ürün adını bul
    const getParentName = (parentId: string | null | undefined) => {
        if (!parentId) return null
        const parent = products.find(p => p.id === parentId)
        return parent?.name || "Silinmiş Ürün"
    }

    // Seçim toggle
    const toggleSelection = (productId: string) => {
        const newSet = new Set(selectedIds)
        if (newSet.has(productId)) {
            newSet.delete(productId)
        } else {
            newSet.add(productId)
        }
        setSelectedIds(newSet)
    }

    // Tümünü seç/kaldır
    const toggleSelectAll = () => {
        if (selectedIds.size === filteredProducts.length) {
            setSelectedIds(new Set())
        } else {
            setSelectedIds(new Set(filteredProducts.map(p => p.id)))
        }
    }

    // Sadece resmi olmayanları seç
    const selectWithoutImage = () => {
        const noImageIds = filteredProducts
            .filter(p => !p.imageUrl)
            .map(p => p.id)
        setSelectedIds(new Set(noImageIds))
    }

    // Sadece bozuk resmi olanları seç
    const selectWithBrokenImage = () => {
        const brokenIds = filteredProducts
            .filter(p => imageStatuses.get(p.id) === "broken")
            .map(p => p.id)
        setSelectedIds(new Set(brokenIds))
    }

    // Seçili ürünlerin detayları
    const selectedProducts = useMemo(() => {
        return filteredProducts.filter(p => selectedIds.has(p.id))
    }, [filteredProducts, selectedIds])

    // URL geçerli mi kontrol et
    const isValidUrl = (url: string) => {
        try {
            new URL(url)
            return url.startsWith("http://") || url.startsWith("https://")
        } catch {
            return false
        }
    }

    // 404 Tarama - <img> onError kullanarak tarayıcı taraflı kontrol
    const startScan = useCallback(async () => {
        const productsWithImage = activeProducts.filter(p => p.imageUrl)
        if (productsWithImage.length === 0) {
            toast({
                title: "Bilgi",
                description: "Kontrol edilecek görsel bulunamadı.",
            })
            return
        }

        setIsScanning(true)
        abortRef.current = false
        setScanProgress({ checked: 0, total: productsWithImage.length })

        const newStatuses = new Map<string, ImageStatus>(imageStatuses)

        // Tüm görselleri "loading" olarak işaretle
        productsWithImage.forEach(p => {
            newStatuses.set(p.id, "loading")
        })
        setImageStatuses(new Map(newStatuses))

        // Batch halinde kontrol (aynı anda max 20 paralel)
        const batchSize = 20
        let checked = 0

        for (let i = 0; i < productsWithImage.length; i += batchSize) {
            if (abortRef.current) break

            const batch = productsWithImage.slice(i, i + batchSize)
            const results = await Promise.all(
                batch.map(product => {
                    return new Promise<{ id: string; status: ImageStatus }>((resolve) => {
                        const img = new Image()
                        const timeout = setTimeout(() => {
                            img.src = ""
                            resolve({ id: product.id, status: "broken" })
                        }, 10000) // 10 saniye timeout

                        img.onload = () => {
                            clearTimeout(timeout)
                            resolve({ id: product.id, status: "ok" })
                        }
                        img.onerror = () => {
                            clearTimeout(timeout)
                            resolve({ id: product.id, status: "broken" })
                        }
                        img.referrerPolicy = "no-referrer"
                        img.src = product.imageUrl!
                    })
                })
            )

            if (abortRef.current) break

            results.forEach(r => {
                newStatuses.set(r.id, r.status)
            })
            checked += batch.length
            setScanProgress({ checked, total: productsWithImage.length })
            setImageStatuses(new Map(newStatuses))
        }

        setIsScanning(false)

        if (!abortRef.current) {
            const brokenCount = Array.from(newStatuses.values()).filter(s => s === "broken").length
            toast({
                title: "Tarama Tamamlandı",
                description: `${productsWithImage.length} görsel kontrol edildi. ${brokenCount} bozuk görsel bulundu.`,
            })
        }
    }, [activeProducts, imageStatuses, toast])

    const stopScan = () => {
        abortRef.current = true
        setIsScanning(false)
    }

    // Dry run - onay dialogunu aç
    const handlePreview = () => {
        if (selectedIds.size === 0) {
            toast({
                title: "Uyarı",
                description: "Lütfen en az bir ürün seçin",
                variant: "destructive"
            })
            return
        }

        if (!newImageUrl || !isValidUrl(newImageUrl)) {
            toast({
                title: "Geçersiz URL",
                description: "Lütfen geçerli bir resim URL'si girin (http:// veya https:// ile başlamalı)",
                variant: "destructive"
            })
            return
        }

        setShowConfirmDialog(true)
    }

    // Güncellemeyi uygula
    const handleExecuteUpdate = async () => {
        setIsUpdating(true)
        setShowConfirmDialog(false)

        try {
            const productsToUpdate = Array.from(selectedIds)

            // Batch işlemleri oluştur (max 450 per batch)
            const chunkSize = 450
            const chunks = []

            for (let i = 0; i < productsToUpdate.length; i += chunkSize) {
                chunks.push(productsToUpdate.slice(i, i + chunkSize))
            }

            let totalUpdated = 0

            for (const chunk of chunks) {
                const operations = chunk.map(id => ({
                    type: "update" as const,
                    collection: "products",
                    id: id,
                    data: {
                        imageUrl: newImageUrl,
                        updatedAt: new Date()
                    }
                }))

                await batchWrite(operations)
                totalUpdated += chunk.length
            }

            setResult({ updated: totalUpdated })
            setSelectedIds(new Set())
            setNewImageUrl("")

            toast({
                title: "Başarılı",
                description: `${totalUpdated} ürünün görseli güncellendi.`,
            })

        } catch (error: any) {
            console.error("Update error:", error)
            toast({
                title: "Hata",
                description: "Güncelleme sırasında bir hata oluştu: " + error.message,
                variant: "destructive",
            })
        } finally {
            setIsUpdating(false)
        }
    }

    // Seçimi temizle
    const handleClear = () => {
        setSelectedIds(new Set())
        setNewImageUrl("")
        setResult(null)
    }

    // Resim URL'sini temizle (boş string yap)
    const handleClearImages = async () => {
        if (selectedIds.size === 0) return

        setIsUpdating(true)
        try {
            const productsToUpdate = Array.from(selectedIds)
            const chunkSize = 450
            const chunks = []
            for (let i = 0; i < productsToUpdate.length; i += chunkSize) {
                chunks.push(productsToUpdate.slice(i, i + chunkSize))
            }

            let totalUpdated = 0
            for (const chunk of chunks) {
                const operations = chunk.map(id => ({
                    type: "update" as const,
                    collection: "products",
                    id: id,
                    data: {
                        imageUrl: null,
                        updatedAt: new Date()
                    }
                }))
                await batchWrite(operations)
                totalUpdated += chunk.length
            }

            setResult({ updated: totalUpdated })
            setSelectedIds(new Set())
            toast({
                title: "Başarılı",
                description: `${totalUpdated} ürünün görseli temizlendi.`,
            })
        } catch (error: any) {
            toast({
                title: "Hata",
                description: "İşlem sırasında hata: " + error.message,
                variant: "destructive",
            })
        } finally {
            setIsUpdating(false)
        }
    }

    // Ürünün görsel durumunu render et
    const renderImageStatus = (product: Product) => {
        if (!product.imageUrl) {
            return (
                <span className="inline-flex items-center gap-1 text-xs text-yellow-600 bg-yellow-50 dark:bg-yellow-950 px-2 py-1 rounded-full font-medium">
                    <ImageOff className="w-3 h-3" />
                    Yok
                </span>
            )
        }

        const status = imageStatuses.get(product.id)

        switch (status) {
            case "loading":
                return (
                    <span className="inline-flex items-center gap-1 text-xs text-blue-600 bg-blue-50 dark:bg-blue-950 px-2 py-1 rounded-full font-medium">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        Kontrol
                    </span>
                )
            case "ok":
                return (
                    <span className="inline-flex items-center gap-1 text-xs text-green-600 bg-green-50 dark:bg-green-950 px-2 py-1 rounded-full font-medium">
                        <CheckCircle className="w-3 h-3" />
                        Geçerli
                    </span>
                )
            case "broken":
                return (
                    <span className="inline-flex items-center gap-1 text-xs text-red-600 bg-red-50 dark:bg-red-950 px-2 py-1 rounded-full font-medium">
                        <CircleAlert className="w-3 h-3" />
                        404
                    </span>
                )
            default:
                return (
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground bg-muted px-2 py-1 rounded-full font-medium">
                        <CircleDashed className="w-3 h-3" />
                        Bekliyor
                    </span>
                )
        }
    }

    if (!isAdmin) {
        return (
            <div className="p-8 text-center text-muted-foreground">
                Yetkisiz erişim.
            </div>
        )
    }

    const filterButtons: { mode: FilterMode; label: string; count?: number }[] = [
        { mode: "problems", label: "Sorunlu", count: stats.noImage + stats.broken },
        { mode: "no-image", label: "Görseli Yok", count: stats.noImage },
        { mode: "broken", label: "Bozuk (404)", count: stats.broken },
        { mode: "all", label: "Tümü", count: stats.total },
    ]

    return (
        <div className="space-y-4 py-4">
            {/* Başlık */}
            <div>
                <h1 className="text-2xl font-bold tracking-tight">Görsel Hata Tespit</h1>
                <p className="text-sm text-muted-foreground">
                    Tüm ürünlerdeki eksik ve bozuk görselleri tespit edin, toplu olarak düzeltin.
                </p>
            </div>

            {/* İstatistik Kartları */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="flex items-center gap-3 p-3 rounded-lg border bg-card">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-blue-50 dark:bg-blue-950 text-blue-600">
                        <ImageIcon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-xs text-muted-foreground truncate">Toplam Ürün</p>
                        <p className="text-lg font-bold leading-tight">{stats.total}</p>
                    </div>
                </div>
                <div className="flex items-center gap-3 p-3 rounded-lg border bg-card">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-green-50 dark:bg-green-950 text-green-600">
                        <CheckCircle className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-xs text-muted-foreground truncate">Görseli Var</p>
                        <p className="text-lg font-bold leading-tight">{stats.withImage}</p>
                    </div>
                </div>
                <div className="flex items-center gap-3 p-3 rounded-lg border bg-card">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-yellow-50 dark:bg-yellow-950 text-yellow-600">
                        <ImageOff className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-xs text-muted-foreground truncate">Görseli Yok</p>
                        <p className="text-lg font-bold leading-tight">{stats.noImage}</p>
                    </div>
                </div>
                <div className="flex items-center gap-3 p-3 rounded-lg border bg-card">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-red-50 dark:bg-red-950 text-red-600">
                        <CircleAlert className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-xs text-muted-foreground truncate">Bozuk (404)</p>
                        <p className="text-lg font-bold leading-tight">{stats.broken}</p>
                    </div>
                </div>
            </div>

            {/* 404 Tarama */}
            <Card>
                <CardContent className="p-4">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
                        <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                                <ScanSearch className="w-4 h-4 text-primary" />
                                <span className="font-medium text-sm">404 Tarama</span>
                            </div>
                            <p className="text-xs text-muted-foreground">
                                Görseli olan ürünlerin URL'lerini kontrol ederek bozuk (404) olanları tespit eder.
                            </p>
                        </div>
                        {isScanning ? (
                            <div className="flex items-center gap-3 shrink-0">
                                <div className="text-xs text-muted-foreground min-w-[100px] text-right">
                                    <span className="font-mono font-medium text-foreground">{scanProgress.checked}</span>
                                    <span> / {scanProgress.total}</span>
                                </div>
                                <div className="w-32 h-2 bg-muted rounded-full overflow-hidden">
                                    <div
                                        className="h-full bg-primary rounded-full transition-all duration-300"
                                        style={{ width: `${scanProgress.total > 0 ? (scanProgress.checked / scanProgress.total) * 100 : 0}%` }}
                                    />
                                </div>
                                <Button variant="outline" size="sm" onClick={stopScan}>
                                    <X className="w-3 h-3 mr-1" />
                                    Durdur
                                </Button>
                            </div>
                        ) : (
                            <Button size="sm" onClick={startScan} className="shrink-0">
                                <ScanSearch className="w-3.5 h-3.5 mr-1.5" />
                                Taramayı Başlat
                            </Button>
                        )}
                    </div>
                </CardContent>
            </Card>

            {/* Kontrol Paneli */}
            <Card>
                <CardContent className="p-4 space-y-3">
                    {/* Arama + Filtre + URL */}
                    <div className="flex flex-col lg:flex-row gap-3">
                        <div className="flex-1">
                            <div className="relative">
                                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                <Input
                                    placeholder="Ürün adı, kategori veya barkod..."
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                    className="pl-9 h-9"
                                />
                            </div>
                        </div>
                        <div className="flex-1">
                            <Input
                                placeholder="Yeni görsel URL'si (https://...)"
                                value={newImageUrl}
                                onChange={(e) => setNewImageUrl(e.target.value)}
                                className="h-9"
                            />
                        </div>
                    </div>

                    {/* Yeni URL Önizleme */}
                    {newImageUrl && isValidUrl(newImageUrl) && (
                        <div className="flex items-center gap-3 p-3 bg-muted/50 rounded-lg">
                            <img
                                src={newImageUrl}
                                alt="Önizleme"
                                className="w-10 h-10 object-cover rounded border shrink-0"
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                    (e.target as HTMLImageElement).src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40'%3E%3Crect fill='%23fee2e2' width='40' height='40'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%23dc2626' font-size='8'%3EHata%3C/text%3E%3C/svg%3E"
                                }}
                            />
                            <p className="font-mono text-xs text-muted-foreground break-all min-w-0">{newImageUrl}</p>
                        </div>
                    )}

                    {/* Filtre Butonları */}
                    <div className="flex flex-wrap items-center gap-2">
                        <Filter className="w-3.5 h-3.5 text-muted-foreground" />
                        {filterButtons.map(fb => (
                            <Button
                                key={fb.mode}
                                variant={filterMode === fb.mode ? "default" : "outline"}
                                size="sm"
                                className="h-7 text-xs"
                                onClick={() => setFilterMode(fb.mode)}
                            >
                                {fb.label}
                                {fb.count !== undefined && (
                                    <span className={`ml-1.5 font-mono ${filterMode === fb.mode ? "opacity-80" : "text-muted-foreground"}`}>
                                        {fb.count}
                                    </span>
                                )}
                            </Button>
                        ))}

                        <div className="w-px h-5 bg-border mx-1 hidden sm:block" />

                        <Button variant="outline" size="sm" className="h-7 text-xs" onClick={toggleSelectAll}>
                            {selectedIds.size === filteredProducts.length && filteredProducts.length > 0 ? "Seçimi Kaldır" : "Tümünü Seç"}
                        </Button>
                        <Button variant="outline" size="sm" className="h-7 text-xs" onClick={selectWithoutImage}>
                            Resmi Olmayanları Seç
                        </Button>
                        {stats.broken > 0 && (
                            <Button variant="outline" size="sm" className="h-7 text-xs" onClick={selectWithBrokenImage}>
                                Bozukları Seç
                            </Button>
                        )}
                        {selectedIds.size > 0 && (
                            <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={handleClear}>
                                <X className="w-3 h-3 mr-1" />
                                Temizle
                            </Button>
                        )}
                    </div>

                    {/* Seçim Özeti ve Aksiyon */}
                    <div className="flex items-center justify-between p-3 bg-muted/30 rounded-lg">
                        <div className="text-sm">
                            <span className="font-semibold">{selectedIds.size}</span>
                            <span className="text-muted-foreground"> ürün seçili</span>
                            <span className="text-muted-foreground text-xs ml-2">
                                (listelenen {filteredProducts.length})
                            </span>
                        </div>
                        <div className="flex gap-2">
                            {selectedIds.size > 0 && (
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-8 text-xs text-red-600 hover:text-red-700 border-red-200 hover:border-red-300"
                                    onClick={handleClearImages}
                                    disabled={isUpdating}
                                >
                                    <ImageOff className="w-3.5 h-3.5 mr-1.5" />
                                    Görselleri Sil
                                </Button>
                            )}
                            <Button
                                onClick={handlePreview}
                                disabled={selectedIds.size === 0 || !newImageUrl || isUpdating}
                                size="sm"
                                className="h-8"
                            >
                                {isUpdating ? (
                                    <>
                                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                                        Güncelleniyor...
                                    </>
                                ) : (
                                    <>
                                        <Play className="mr-1.5 h-3.5 w-3.5" />
                                        Önizle & Güncelle
                                    </>
                                )}
                            </Button>
                        </div>
                    </div>

                    {/* Başarı Mesajı */}
                    {result && (
                        <div className="flex items-center gap-2 text-green-600 font-medium p-3 bg-green-50 dark:bg-green-950 rounded-lg text-sm">
                            <CheckCircle className="w-4 h-4 shrink-0" />
                            <span>İşlem Başarılı: {result.updated} ürün güncellendi.</span>
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* Ürün Listesi */}
            <Card>
                <CardHeader className="py-3 px-4">
                    <CardTitle className="text-base">
                        Ürünler ({filteredProducts.length})
                    </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                    {filteredProducts.length === 0 ? (
                        <div className="text-center p-8 text-muted-foreground text-sm">
                            {searchTerm ? "Arama kriterinize uygun ürün bulunamadı." : "Bu filtreye uygun ürün bulunamadı."}
                        </div>
                    ) : (
                        <div className="border-t">
                            <div className="max-h-[calc(100vh-520px)] overflow-auto">
                                <Table>
                                    <TableHeader className="sticky top-0 bg-background z-10">
                                        <TableRow>
                                            <TableHead className="w-10 px-3">
                                                <Checkbox
                                                    checked={selectedIds.size === filteredProducts.length && filteredProducts.length > 0}
                                                    onCheckedChange={toggleSelectAll}
                                                />
                                            </TableHead>
                                            <TableHead className="w-12 px-2">Görsel</TableHead>
                                            <TableHead className="min-w-[180px]">Ürün Adı</TableHead>
                                            <TableHead className="w-[120px]">Kategori</TableHead>
                                            <TableHead className="w-[150px]">Ana Ürün</TableHead>
                                            <TableHead className="w-[90px] text-center">Durum</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {filteredProducts.map(product => {
                                            const isSelected = selectedIds.has(product.id)
                                            const parentName = getParentName(product.parentProductId)

                                            return (
                                                <TableRow
                                                    key={product.id}
                                                    className={`cursor-pointer ${isSelected ? "bg-primary/5" : "hover:bg-muted/50"}`}
                                                    onClick={() => toggleSelection(product.id)}
                                                >
                                                    <TableCell className="px-3" onClick={e => e.stopPropagation()}>
                                                        <Checkbox
                                                            checked={isSelected}
                                                            onCheckedChange={() => toggleSelection(product.id)}
                                                        />
                                                    </TableCell>
                                                    <TableCell className="px-2">
                                                        {product.imageUrl ? (
                                                            <img
                                                                src={product.imageUrl}
                                                                alt=""
                                                                className="w-9 h-9 rounded border object-cover"
                                                                referrerPolicy="no-referrer"
                                                                onError={(e) => {
                                                                    (e.target as HTMLImageElement).src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='36' height='36'%3E%3Crect fill='%23fee2e2' width='36' height='36' rx='4'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%23dc2626' font-size='8'%3E404%3C/text%3E%3C/svg%3E"
                                                                }}
                                                            />
                                                        ) : (
                                                            <div className="w-9 h-9 rounded border bg-muted flex items-center justify-center">
                                                                <ImageOff className="w-3.5 h-3.5 text-muted-foreground" />
                                                            </div>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="font-medium text-sm">{product.name}</TableCell>
                                                    <TableCell className="text-muted-foreground text-xs">{product.category || "-"}</TableCell>
                                                    <TableCell className="text-xs text-muted-foreground">
                                                        {parentName || "-"}
                                                    </TableCell>
                                                    <TableCell className="text-center">
                                                        {renderImageStatus(product)}
                                                    </TableCell>
                                                </TableRow>
                                            )
                                        })}
                                    </TableBody>
                                </Table>
                            </div>
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* Onay Dialog */}
            <Dialog open={showConfirmDialog} onOpenChange={setShowConfirmDialog}>
                <DialogContent className="max-w-lg">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <AlertTriangle className="w-5 h-5 text-yellow-500" />
                            Güncelleme Onayı
                        </DialogTitle>
                        <DialogDescription>
                            Aşağıdaki değişiklikleri uygulamak üzeresiniz.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-4 py-2">
                        {/* Özet */}
                        <div className="p-3 bg-muted rounded-lg space-y-3">
                            <div className="flex items-center justify-between">
                                <span className="text-sm text-muted-foreground">Güncellenecek:</span>
                                <span className="font-bold text-lg">{selectedIds.size} ürün</span>
                            </div>
                            <div className="border-t pt-3">
                                <span className="text-xs text-muted-foreground block mb-2">Yeni Görsel:</span>
                                <div className="flex items-center gap-3">
                                    <img
                                        src={newImageUrl}
                                        alt="Yeni Görsel"
                                        className="w-12 h-12 object-cover rounded border shrink-0"
                                        referrerPolicy="no-referrer"
                                    />
                                    <code className="text-xs bg-background p-2 rounded border flex-1 break-all">
                                        {newImageUrl}
                                    </code>
                                </div>
                            </div>
                        </div>

                        {/* Etkilenecek Ürünler */}
                        <div>
                            <Label className="mb-2 block text-sm">Etkilenecek Ürünler:</Label>
                            <div className="max-h-40 overflow-auto border rounded-md">
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead className="text-xs">Ürün Adı</TableHead>
                                            <TableHead className="text-xs w-16">Mevcut</TableHead>
                                            <TableHead className="text-xs w-8 text-center">→</TableHead>
                                            <TableHead className="text-xs w-16">Yeni</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {selectedProducts.slice(0, 10).map(product => (
                                            <TableRow key={product.id}>
                                                <TableCell className="font-medium text-xs py-1.5">{product.name}</TableCell>
                                                <TableCell className="py-1.5">
                                                    {product.imageUrl ? (
                                                        <img
                                                            src={product.imageUrl}
                                                            alt=""
                                                            className="w-7 h-7 rounded border object-cover"
                                                            referrerPolicy="no-referrer"
                                                        />
                                                    ) : (
                                                        <span className="text-xs text-muted-foreground">Yok</span>
                                                    )}
                                                </TableCell>
                                                <TableCell className="text-center text-muted-foreground py-1.5">→</TableCell>
                                                <TableCell className="py-1.5">
                                                    <img
                                                        src={newImageUrl}
                                                        alt=""
                                                        className="w-7 h-7 rounded border object-cover"
                                                        referrerPolicy="no-referrer"
                                                    />
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                        {selectedProducts.length > 10 && (
                                            <TableRow>
                                                <TableCell colSpan={4} className="text-center text-xs text-muted-foreground py-1.5">
                                                    ... ve {selectedProducts.length - 10} ürün daha
                                                </TableCell>
                                            </TableRow>
                                        )}
                                    </TableBody>
                                </Table>
                            </div>
                        </div>
                    </div>

                    <DialogFooter>
                        <Button variant="outline" onClick={() => setShowConfirmDialog(false)}>
                            İptal
                        </Button>
                        <Button onClick={handleExecuteUpdate} className="bg-green-600 hover:bg-green-700">
                            <CheckCircle className="w-4 h-4 mr-2" />
                            Onayla ve Güncelle
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}
