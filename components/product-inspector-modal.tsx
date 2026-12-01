'use client'

import { useState, useMemo, useEffect } from 'react'
import {
    collection,
    getDocs,
    doc,
    getDoc,
    query,
    where,
} from 'firebase/firestore'
import { db } from '@/lib/firebase/config'
import { useProductsContext } from '@/contexts/products-context'
import { useProductSearchRanking } from '@/contexts/product-search-ranking-context'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog'
import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
} from '@/components/ui/command'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table'
import {
  Loader2,
  Search,
  Package,
  ShoppingCart,
  TrendingUp,
  FileText,
  RefreshCw,
  ArrowLeft,
} from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import {
    Product,
    Purchase,
    Sale,
    Log,
    Refund,
    Supplier
} from '@/types'
import { formatCurrency, formatNumber } from '@/lib/utils/number-format'
import { searchProducts } from '@/lib/search'

interface ProductInspectorData {
    product: Product
    purchases: Purchase[]
    sales: Sale[]
    logs: Log[]
    refunds: Refund[]
    suppliers: Map<string, Supplier>
}

interface ProductStats {
    totalPurchased: number
    totalSold: number
    totalRevenue: number
    totalCost: number
    totalProfit: number
    totalRefunded: number
    profitMargin: number
}

interface ProductInspectorModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    initialProductId?: string
}

function getRefundDate(refund: Refund) {
    return refund.refundedAt || refund.timestamp
}

function getRefundItemAmount(item: Refund['items'][number]) {
    return item.total ?? item.refundAmount ?? 0
}

function getRefundPaymentLabel(refund: Refund) {
    const paymentType = refund.originalSale?.paymentType || refund.refundMethod
    if (paymentType === 'cash') return 'Nakit'
    if (paymentType === 'card') return 'Kart'
    if (paymentType === 'credit') return 'Veresiye'
    return 'Bilinmeyen'
}

export function ProductInspectorModal({
    open,
    onOpenChange,
    initialProductId,
}: ProductInspectorModalProps) {
    const { products, loading: productsLoading } = useProductsContext()
    const { salesRankByProductId } = useProductSearchRanking()
    const { toast } = useToast()

    const [searchQuery, setSearchQuery] = useState('')
    const [selectedProductId, setSelectedProductId] = useState<string | null>(initialProductId || null)
    const [data, setData] = useState<ProductInspectorData | null>(null)
    const [loading, setLoading] = useState(false)
    const [showSearch, setShowSearch] = useState(!initialProductId)

    // Reset state when modal opens/closes
    useEffect(() => {
        if (open) {
            if (initialProductId) {
                setSelectedProductId(initialProductId)
                setShowSearch(false)
            } else {
                setSelectedProductId(null)
                setShowSearch(true)
            }
            setSearchQuery('')
            setData(null)
        }
    }, [open, initialProductId])

    // Fetch product data when a product is selected
    useEffect(() => {
        if (selectedProductId && open) {
            fetchProductData(selectedProductId)
        }
    }, [selectedProductId, open])

    // Filter products based on search query
    const filteredProducts = useMemo(() => {
        return searchProducts(products, searchQuery, { mode: 'modal', limit: 20, salesRankByProductId })
    }, [products, searchQuery, salesRankByProductId])

    // Calculate statistics
    const stats = useMemo((): ProductStats | null => {
        if (!data || !data.product) return null

        const totalPurchased = data.purchases.reduce((sum, purchase) => {
            return sum + purchase.items.reduce((itemSum, item) => itemSum + item.quantity, 0)
        }, 0)

        const totalSold = data.sales.reduce((sum, sale) => {
            return sum + sale.items.reduce((itemSum, item) => itemSum + item.quantity, 0)
        }, 0)

        const totalRevenue = data.sales.reduce((sum, sale) => {
            return sum + sale.items.reduce((itemSum, item) => itemSum + item.subtotal, 0)
        }, 0)

        const totalCost = data.sales.reduce((sum, sale) => {
            return sum + sale.items.reduce((itemSum, item) => itemSum + (item.quantity * item.unitCost), 0)
        }, 0)

        const totalProfit = totalRevenue - totalCost

        const totalRefunded = data.refunds.reduce((sum, refund) => {
            return sum + refund.items
                .filter(item => item.productId === data.product.id)
                .reduce((itemSum, item) => itemSum + getRefundItemAmount(item), 0)
        }, 0)

        return {
            totalPurchased,
            totalSold,
            totalRevenue,
            totalCost,
            totalProfit,
            totalRefunded,
            profitMargin: totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0,
        }
    }, [data])

    const fetchProductData = async (productId: string) => {
        setLoading(true)

        try {
            // Fetch product
            const productRef = doc(db, 'products', productId)
            const productSnap = await getDoc(productRef)

            if (!productSnap.exists()) {
                toast({
                    title: 'Ürün Bulunamadı',
                    description: 'Bu ID\'ye sahip bir ürün bulunamadı',
                    variant: 'destructive',
                })
                setLoading(false)
                return
            }

            const product = { id: productSnap.id, ...productSnap.data() } as Product

            // Fetch all purchases
            const purchasesSnap = await getDocs(query(
                collection(db, 'purchases'),
                where('productIds', 'array-contains', productId)
            ))
            const allPurchases = purchasesSnap.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            })) as Purchase[]

            // Filter purchases that contain this product
            const productPurchases = allPurchases
                .map(purchase => ({
                    ...purchase,
                    items: purchase.items.filter(item => item.productId === productId)
                }))
                .filter(purchase => purchase.items.length > 0)

            // Fetch all sales
            const salesSnap = await getDocs(query(
                collection(db, 'sales'),
                where('productIds', 'array-contains', productId)
            ))
            const allSales = salesSnap.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            })) as Sale[]

            // Filter sales that contain this product
            const productSales = allSales
                .map(sale => ({
                    ...sale,
                    items: sale.items.filter(item => item.productId === productId)
                }))
                .filter(sale => sale.items.length > 0)

            // Fetch logs related to this product
            const logsSnap = await getDocs(query(
                collection(db, 'logs'),
                where('metadata.productId', '==', productId)
            ))
            const allLogs = logsSnap.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            })) as Log[]

            const productLogs = allLogs

            // Fetch refunds related to this product
            const refundsSnap = await getDocs(query(
                collection(db, 'refunds'),
                where('productIds', 'array-contains', productId)
            ))
            const allRefunds = refundsSnap.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            })) as Refund[]

            // Filter refunds that contain this product
            const productRefunds = allRefunds.filter(refund =>
                refund.items.some(item => item.productId === productId)
            )

            // Fetch all suppliers for reference
            const suppliersRef = collection(db, 'suppliers')
            const suppliersSnap = await getDocs(suppliersRef)
            const suppliersMap = new Map<string, Supplier>()
            suppliersSnap.docs.forEach(doc => {
                suppliersMap.set(doc.id, { id: doc.id, ...doc.data() } as Supplier)
            })

            setData({
                product,
                purchases: productPurchases,
                sales: productSales,
                logs: productLogs,
                refunds: productRefunds,
                suppliers: suppliersMap,
            })
            setShowSearch(false)
        } catch (error) {
            console.error('Veri çekme hatası:', error)
            toast({
                title: 'Hata',
                description: 'Veriler yüklenirken bir hata oluştu',
                variant: 'destructive',
            })
        } finally {
            setLoading(false)
        }
    }

    const handleProductSelect = (productId: string) => {
        setSelectedProductId(productId)
        setSearchQuery('')
    }

    const handleBackToSearch = () => {
        setShowSearch(true)
        setData(null)
        setSelectedProductId(null)
        setSearchQuery('')
    }

    const formatDate = (timestamp: any): string => {
        if (!timestamp) return '-'
        try {
            let date: Date
            if (timestamp instanceof Date) {
                date = timestamp
            } else if (typeof timestamp === 'string') {
                date = new Date(timestamp)
            } else if (timestamp.seconds !== undefined) {
                date = new Date(timestamp.seconds * 1000)
            } else if (timestamp.toDate && typeof timestamp.toDate === 'function') {
                date = timestamp.toDate()
            } else {
                return '-'
            }
            return date.toLocaleDateString('tr-TR')
        } catch {
            return '-'
        }
    }

    const formatDateTime = (timestamp: any): string => {
        if (!timestamp) return '-'
        try {
            let date: Date
            if (timestamp instanceof Date) {
                date = timestamp
            } else if (typeof timestamp === 'string') {
                date = new Date(timestamp)
            } else if (timestamp.seconds !== undefined) {
                date = new Date(timestamp.seconds * 1000)
            } else if (timestamp.toDate && typeof timestamp.toDate === 'function') {
                date = timestamp.toDate()
            } else {
                return '-'
            }
            return `${date.toLocaleDateString('tr-TR')} ${date.toLocaleTimeString('tr-TR')}`
        } catch {
            return '-'
        }
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[900px] max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <Search className="w-5 h-5 text-primary" />
                        Ürün İncele
                    </DialogTitle>
                    <DialogDescription>
                        Bir ürün arayın veya seçin, tüm detaylarını görüntüleyin
                    </DialogDescription>
                </DialogHeader>

                {/* Search View */}
                {showSearch && (
                    <div className="mt-2">
                        <Command className="border rounded-lg" shouldFilter={false}>
                            <CommandInput
                                placeholder="Ürün adı, barkod veya kategori ara..."
                                value={searchQuery}
                                onValueChange={setSearchQuery}
                            />
                            <CommandList className="max-h-[400px]">
                                <CommandEmpty>
                                    {productsLoading ? (
                                        <div className="flex items-center justify-center py-6">
                                            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                                            <span className="ml-2 text-muted-foreground">Yükleniyor...</span>
                                        </div>
                                    ) : (
                                        'Ürün bulunamadı'
                                    )}
                                </CommandEmpty>
                                <CommandGroup heading="Ürünler">
                                    {filteredProducts.map((product) => (
                                        <CommandItem
                                            key={product.id}
                                            value={product.name}
                                            onSelect={() => handleProductSelect(product.id)}
                                            className="cursor-pointer"
                                        >
                                            <div className="flex items-center gap-3 w-full">
                                                {product.imageUrl ? (
                                                    <img
                                                        src={product.imageUrl}
                                                        alt={product.name}
                                                        className="w-10 h-10 object-cover rounded-md border"
                                                        referrerPolicy="no-referrer"
                                                    />
                                                ) : (
                                                    <div className="w-10 h-10 bg-muted rounded-md flex items-center justify-center">
                                                        <Package className="w-5 h-5 text-muted-foreground" />
                                                    </div>
                                                )}
                                                <div className="flex-1 min-w-0">
                                                    <p className="font-medium truncate">{product.name}</p>
                                                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                                        <span>{product.category}</span>
                                                        <span>•</span>
                                                        <span>Stok: {product.stock}</span>
                                                        {product.barcode && (
                                                            <>
                                                                <span>•</span>
                                                                <span className="font-mono">{product.barcode}</span>
                                                            </>
                                                        )}
                                                    </div>
                                                </div>
                                                <div className="text-right">
                                                    <p className="font-semibold text-primary">{formatCurrency(product.salePrice)}</p>
                                                </div>
                                            </div>
                                        </CommandItem>
                                    ))}
                                </CommandGroup>
                            </CommandList>
                        </Command>
                    </div>
                )}

                {/* Loading State */}
                {loading && (
                    <div className="flex flex-col items-center justify-center py-12">
                        <Loader2 className="w-10 h-10 animate-spin text-primary mb-4" />
                        <p className="text-muted-foreground">Ürün verileri yükleniyor...</p>
                    </div>
                )}

                {/* Product Details View */}
                {!showSearch && data && !loading && (
                    <div className="space-y-4 mt-2">
                        {/* Back Button */}
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={handleBackToSearch}
                            className="mb-2"
                        >
                            <ArrowLeft className="w-4 h-4 mr-2" />
                            Farklı ürün ara
                        </Button>

                        {/* Product Info Card */}
                        <Card>
                            <CardContent className="pt-4">
                                <div className="flex items-start gap-4">
                                    {data.product.imageUrl ? (
                                        <img
                                            src={data.product.imageUrl}
                                            alt={data.product.name}
                                            className="w-20 h-20 object-cover rounded-lg border-2 border-border"
                                            referrerPolicy="no-referrer"
                                        />
                                    ) : (
                                        <div className="w-20 h-20 bg-muted rounded-lg flex items-center justify-center border-2 border-border">
                                            <Package className="w-8 h-8 text-muted-foreground" />
                                        </div>
                                    )}
                                    <div className="flex-1">
                                        <h3 className="text-xl font-bold text-foreground">{data.product.name}</h3>
                                        <p className="text-xs text-muted-foreground font-mono mb-2">ID: {data.product.id}</p>
                                        <div className="flex flex-wrap gap-2">
                                            <Badge variant="outline">{data.product.category}</Badge>
                                            <Badge variant="outline">{data.product.unit}</Badge>
                                            <Badge variant={data.product.isArchived ? 'destructive' : 'default'}>
                                                {data.product.isArchived ? 'Arşivlenmiş' : 'Aktif'}
                                            </Badge>
                                        </div>
                                    </div>
                                </div>

                                {/* Quick Info Grid */}
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-4">
                                    <div className="p-3 bg-muted rounded-lg">
                                        <p className="text-xs text-muted-foreground">Stok</p>
                                        <p className="text-lg font-bold">{data.product.stock}</p>
                                    </div>
                                    <div className="p-3 bg-muted rounded-lg">
                                        <p className="text-xs text-muted-foreground">Satış Fiyatı</p>
                                        <p className="text-lg font-bold text-primary">{formatCurrency(data.product.salePrice)}</p>
                                    </div>
                                    <div className="p-3 bg-muted rounded-lg">
                                        <p className="text-xs text-muted-foreground">Ortalama Maliyet</p>
                                        <p className="text-lg font-bold">{formatCurrency(data.product.averageCost)}</p>
                                    </div>
                                    <div className="p-3 bg-muted rounded-lg">
                                        <p className="text-xs text-muted-foreground">Barkod</p>
                                        <p className="text-sm font-mono truncate">{data.product.barcode || 'Yok'}</p>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>

                        {/* Statistics Cards */}
                        {stats && (
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                <Card className="p-3">
                                    <p className="text-xs text-muted-foreground mb-1">Toplam Alım</p>
                                    <p className="text-xl font-bold">{formatNumber(stats.totalPurchased)}</p>
                                    <p className="text-xs text-muted-foreground">{data.product.unit}</p>
                                </Card>
                                <Card className="p-3">
                                    <p className="text-xs text-muted-foreground mb-1">Toplam Satış</p>
                                    <p className="text-xl font-bold">{formatNumber(stats.totalSold)}</p>
                                    <p className="text-xs text-muted-foreground">{data.product.unit}</p>
                                </Card>
                                <Card className="p-3">
                                    <p className="text-xs text-muted-foreground mb-1">Toplam Ciro</p>
                                    <p className="text-xl font-bold text-primary">{formatCurrency(stats.totalRevenue)}</p>
                                </Card>
                                <Card className="p-3">
                                    <p className="text-xs text-muted-foreground mb-1">Toplam Kar</p>
                                    <p className={`text-xl font-bold ${stats.totalProfit >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                                        {formatCurrency(stats.totalProfit)}
                                    </p>
                                    <p className="text-xs text-muted-foreground">%{stats.profitMargin.toFixed(1)} marj</p>
                                </Card>
                            </div>
                        )}

                        {/* Tabs for History */}
                        <Tabs defaultValue="sales" className="w-full">
                            <TabsList className="grid w-full grid-cols-4 h-auto">
                                <TabsTrigger value="sales" className="text-xs sm:text-sm py-2">
                                    Satışlar ({data.sales.length})
                                </TabsTrigger>
                                <TabsTrigger value="purchases" className="text-xs sm:text-sm py-2">
                                    Alımlar ({data.purchases.length})
                                </TabsTrigger>
                                <TabsTrigger value="refunds" className="text-xs sm:text-sm py-2">
                                    İadeler ({data.refunds.length})
                                </TabsTrigger>
                                <TabsTrigger value="logs" className="text-xs sm:text-sm py-2">
                                    Loglar ({data.logs.length})
                                </TabsTrigger>
                            </TabsList>

                            {/* Sales Tab */}
                            <TabsContent value="sales" className="mt-3">
                                {data.sales.length === 0 ? (
                                    <div className="text-center py-8">
                                        <TrendingUp className="w-10 h-10 mx-auto text-muted-foreground mb-3" />
                                        <p className="text-muted-foreground">Henüz satış kaydı yok</p>
                                    </div>
                                ) : (
                                    <div className="overflow-x-auto max-h-[250px] overflow-y-auto border rounded-lg">
                                        <Table>
                                            <TableHeader>
                                                <TableRow>
                                                    <TableHead>Tarih</TableHead>
                                                    <TableHead className="text-right">Adet</TableHead>
                                                    <TableHead className="text-right">Toplam</TableHead>
                                                    <TableHead className="text-right">Kar</TableHead>
                                                </TableRow>
                                            </TableHeader>
                                            <TableBody>
                                                {data.sales.slice(0, 20).flatMap((sale) =>
                                                    sale.items.map((item, idx) => {
                                                        const profit = item.subtotal - (item.quantity * item.unitCost)
                                                        return (
                                                            <TableRow key={`${sale.id}-${idx}`}>
                                                                <TableCell className="text-xs">{formatDate(sale.timestamp)}</TableCell>
                                                                <TableCell className="text-right font-medium">{item.quantity}</TableCell>
                                                                <TableCell className="text-right">{formatCurrency(item.subtotal)}</TableCell>
                                                                <TableCell className={`text-right font-medium ${profit >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                                                                    {formatCurrency(profit)}
                                                                </TableCell>
                                                            </TableRow>
                                                        )
                                                    })
                                                )}
                                            </TableBody>
                                        </Table>
                                    </div>
                                )}
                            </TabsContent>

                            {/* Purchases Tab */}
                            <TabsContent value="purchases" className="mt-3">
                                {data.purchases.length === 0 ? (
                                    <div className="text-center py-8">
                                        <ShoppingCart className="w-10 h-10 mx-auto text-muted-foreground mb-3" />
                                        <p className="text-muted-foreground">Henüz alım kaydı yok</p>
                                    </div>
                                ) : (
                                    <div className="overflow-x-auto max-h-[250px] overflow-y-auto border rounded-lg">
                                        <Table>
                                            <TableHeader>
                                                <TableRow>
                                                    <TableHead>Tarih</TableHead>
                                                    <TableHead>Tedarikçi</TableHead>
                                                    <TableHead className="text-right">Adet</TableHead>
                                                    <TableHead className="text-right">Birim Fiyat</TableHead>
                                                </TableRow>
                                            </TableHeader>
                                            <TableBody>
                                                {data.purchases.slice(0, 20).flatMap((purchase) =>
                                                    purchase.items.map((item, idx) => {
                                                        const supplier = data.suppliers.get(purchase.supplierId)
                                                        return (
                                                            <TableRow key={`${purchase.id}-${idx}`}>
                                                                <TableCell className="text-xs">{formatDate(purchase.timestamp)}</TableCell>
                                                                <TableCell className="text-xs">{supplier?.name || 'Bilinmiyor'}</TableCell>
                                                                <TableCell className="text-right font-medium">{item.quantity}</TableCell>
                                                                <TableCell className="text-right">{formatCurrency(item.unitCost)}</TableCell>
                                                            </TableRow>
                                                        )
                                                    })
                                                )}
                                            </TableBody>
                                        </Table>
                                    </div>
                                )}
                            </TabsContent>

                            {/* Refunds Tab */}
                            <TabsContent value="refunds" className="mt-3">
                                {data.refunds.length === 0 ? (
                                    <div className="text-center py-8">
                                        <RefreshCw className="w-10 h-10 mx-auto text-muted-foreground mb-3" />
                                        <p className="text-muted-foreground">Henüz iade kaydı yok</p>
                                    </div>
                                ) : (
                                    <div className="overflow-x-auto max-h-[250px] overflow-y-auto border rounded-lg">
                                        <Table>
                                            <TableHeader>
                                                <TableRow>
                                                    <TableHead>Tarih</TableHead>
                                                    <TableHead>Yöntem</TableHead>
                                                    <TableHead className="text-right">Adet</TableHead>
                                                    <TableHead className="text-right">Tutar</TableHead>
                                                </TableRow>
                                            </TableHeader>
                                            <TableBody>
                                                {data.refunds.slice(0, 20).flatMap((refund) =>
                                                    refund.items
                                                        .filter(item => item.productId === data.product.id)
                                                        .map((item, idx) => (
                                                            <TableRow key={`${refund.id}-${idx}`}>
                                                                <TableCell className="text-xs">{formatDate(getRefundDate(refund))}</TableCell>
                                                                <TableCell>
                                                                    <Badge variant="outline" className="text-xs">
                                                                        {getRefundPaymentLabel(refund)}
                                                                    </Badge>
                                                                </TableCell>
                                                                <TableCell className="text-right font-medium">{item.quantity}</TableCell>
                                                                <TableCell className="text-right font-medium text-red-600">
                                                                    {formatCurrency(getRefundItemAmount(item))}
                                                                </TableCell>
                                                            </TableRow>
                                                        ))
                                                )}
                                            </TableBody>
                                        </Table>
                                    </div>
                                )}
                            </TabsContent>

                            {/* Logs Tab */}
                            <TabsContent value="logs" className="mt-3">
                                {data.logs.length === 0 ? (
                                    <div className="text-center py-8">
                                        <FileText className="w-10 h-10 mx-auto text-muted-foreground mb-3" />
                                        <p className="text-muted-foreground">Henüz log kaydı yok</p>
                                    </div>
                                ) : (
                                    <div className="space-y-2 max-h-[250px] overflow-y-auto">
                                        {data.logs.slice(0, 20).map((log) => (
                                            <div
                                                key={log.id}
                                                className="p-3 bg-muted rounded-lg border border-border text-sm"
                                            >
                                                <div className="flex items-start justify-between mb-1">
                                                    <Badge variant="outline" className="text-xs">
                                                        {log.type === 'stock_adjustment' ? 'Stok Düzeltme' :
                                                            log.type === 'split_product' ? 'Ürün Bölme' : log.type}
                                                    </Badge>
                                                    <span className="text-xs text-muted-foreground">
                                                        {formatDateTime(log.timestamp)}
                                                    </span>
                                                </div>
                                                <p className="text-xs text-foreground">{log.description}</p>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </TabsContent>
                        </Tabs>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    )
}
