"use client"

import { useState, useMemo } from "react"
import { useAuth } from "@/contexts/auth-context"
import { useProductsContext } from "@/contexts/products-context"
import { useProductSearchRanking } from "@/contexts/product-search-ranking-context"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { useToast } from "@/hooks/use-toast"
import { Product } from "@/types"
import { Loader2, ArrowLeft, Search, Scale, Calculator, ArrowRight, Merge, Trash2, AlertTriangle, CheckCircle2 } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
    collection,
    doc as firestoreDoc,
    getDocs,
    query,
    serverTimestamp,
    where,
    writeBatch,
} from "firebase/firestore"
import { db } from "@/lib/firebase/config"
import { searchProducts } from "@/lib/search"
import { addSaleStatsChangeToWriter } from "@/lib/firebase/daily-stats"

type DryRunAction =
    | { type: "UPDATE_WEIGHT"; productId: string; productName: string; oldWeight: number | null; newWeight: number }
    | { type: "MERGE"; sourceId: string; sourceName: string; targetId: string; targetName: string; stockToTransfer: number; salesToTransfer: number }
    | { type: "DELETE"; productId: string; productName: string }

type MergeBatchOperation = {
    type: "set" | "update" | "delete"
    collection: string
    id: string
    data?: any
    statsChange?: {
        oldSale: any
        newSale: any
    }
}

async function commitMergeOperations(operations: MergeBatchOperation[]) {
    const chunkSize = 80

    for (let i = 0; i < operations.length; i += chunkSize) {
        const batch = writeBatch(db)

        operations.slice(i, i + chunkSize).forEach((op) => {
            const docRef = firestoreDoc(db, op.collection, op.id)

            switch (op.type) {
                case "set":
                    batch.set(docRef, { ...op.data, updatedAt: serverTimestamp() })
                    break
                case "update":
                    batch.update(docRef, { ...op.data, updatedAt: serverTimestamp() })
                    break
                case "delete":
                    batch.delete(docRef)
                    break
            }

            if (op.statsChange) {
                addSaleStatsChangeToWriter(batch, op.statsChange.oldSale, op.statsChange.newSale)
            }
        })

        await batch.commit()
    }
}

export default function SplitProductManagerPage() {
    const { userProfile } = useAuth()
    const { products } = useProductsContext()
    const { salesRankByProductId } = useProductSearchRanking()
    const { toast } = useToast()

    const [selectedParentId, setSelectedParentId] = useState<string | null>(null)
    const [searchTerm, setSearchTerm] = useState("")
    const [selectedChildIds, setSelectedChildIds] = useState<Set<string>>(new Set())

    // Dry Run State
    const [dryRunOpen, setDryRunOpen] = useState(false)
    const [dryRunActions, setDryRunActions] = useState<DryRunAction[]>([])
    const [isExecuting, setIsExecuting] = useState(false)
    const [pendingExecution, setPendingExecution] = useState<() => Promise<void> | void>(() => { })

    const isAdmin = userProfile?.role === "admin"

    // Group 1: Filter parents (Products that have children OR are marked splittable)
    // We strictly look for products that ARE listed as 'parentProductId' by others.
    const parentProducts = useMemo(() => {
        const parentIds = new Set(products.map(p => p.parentProductId).filter(Boolean))
        const candidates = products.filter(p => parentIds.has(p.id) || (p.isSplittable && p.stock > 0))
        return searchProducts(candidates, searchTerm, { mode: "admin", salesRankByProductId })
    }, [products, searchTerm, salesRankByProductId])

    // Get children of selected parent
    const childProducts = useMemo(() => {
        if (!selectedParentId) return []
        return products.filter(p => p.parentProductId === selectedParentId)
    }, [products, selectedParentId])

    const selectedParent = products.find(p => p.id === selectedParentId)

    // Actions

    const handleSelectChild = (id: string, checked: boolean) => {
        const next = new Set(selectedChildIds)
        if (checked) next.add(id)
        else next.delete(id)
        setSelectedChildIds(next)
    }

    const prepareWeightUpdate = (product: Product, newWeight: number) => {
        const actions: DryRunAction[] = [
            {
                type: "UPDATE_WEIGHT",
                productId: product.id,
                productName: product.name,
                oldWeight: product.weight || null,
                newWeight: newWeight
            }
        ]

        setDryRunActions(actions)
        setPendingExecution(() => async () => {
            await executeWeightUpdate(product.id, newWeight)
        })
        setDryRunOpen(true)
    }

    const executeWeightUpdate = async (productId: string, weight: number) => {
        setIsExecuting(true)
        try {
            await commitMergeOperations([
                {
                    type: "update",
                    collection: "products",
                    id: productId,
                    data: {
                        weight: weight,
                        unit: "adet", // Ensure unit is correct
                        updatedAt: new Date()
                    }
                }
            ])
            toast({ title: "Başarılı", description: "Ürün ağırlığı güncellendi." })
            setDryRunOpen(false)
        } catch (error: any) {
            toast({ title: "Hata", description: error.message, variant: "destructive" })
        } finally {
            setIsExecuting(false)
        }
    }

    const prepareMerge = async () => {
        if (selectedChildIds.size < 2) {
            toast({ title: "Uyarı", description: "Birleştirme için en az 2 ürün seçmelisiniz." })
            return
        }

        const selectedProducts = childProducts.filter(p => selectedChildIds.has(p.id))

        // The variant with the most stock becomes the target; the rest are merged into it
        const sorted = [...selectedProducts].sort((a, b) => b.stock - a.stock)
        const target = sorted[0]
        const sources = sorted.slice(1)

        const actions: DryRunAction[] = []

        sources.forEach(source => {
            actions.push({
                type: "MERGE",
                sourceId: source.id,
                sourceName: source.name,
                targetId: target.id,
                targetName: target.name,
                stockToTransfer: source.stock,
                salesToTransfer: -1 // Unknown until execution/fetch
            })
            actions.push({
                type: "DELETE",
                productId: source.id,
                productName: source.name
            })
        })

        setDryRunActions(actions)
        setPendingExecution(() => async () => {
            await executeMerge(target, sources)
        })
        setDryRunOpen(true)
    }

    const executeMerge = async (target: Product, sources: Product[]) => {
        setIsExecuting(true)
        try {
            const batchOperations: MergeBatchOperation[] = []
            let totalStockAdded = 0

            // Update Target Stock
            const stockFromSources = sources.reduce((acc, s) => acc + s.stock, 0)
            const newStock = target.stock + stockFromSources
            totalStockAdded = stockFromSources

            batchOperations.push({
                type: "update",
                collection: "products",
                id: target.id,
                data: {
                    stock: newStock,
                    updatedAt: new Date()
                }
            })

            // Move sales that reference any source product.
            // Note: 'array-contains-any' accepts at most 10 values.
            const sourceIds = sources.map(s => s.id)
            const salesQuery = query(
                collection(db, "sales"),
                where("productIds", "array-contains-any", sourceIds)
            )

            const salesSnapshot = await getDocs(salesQuery)
            let salesUpdatedCount = 0

            salesSnapshot.forEach(saleDoc => {
                const sale = saleDoc.data()
                let isModified = false
                const newItems = sale.items.map((item: any) => {
                    if (sourceIds.includes(item.productId)) {
                        isModified = true
                        salesUpdatedCount++
                        return {
                            ...item,
                            productId: target.id,
                            productName: target.name,
                            // Keep original price/cost for history accuracy? 
                            // Or update? Usually keeping historic record as is but pointing to new ID is safer for references.
                        }
                    }
                    return item
                })

                if (isModified) {
                    const newProductIds = newItems.map((item: any) => item.productId)
                    const oldSale = { id: saleDoc.id, ...sale }
                    const newSale = {
                        ...oldSale,
                        items: newItems,
                        productIds: newProductIds,
                    }

                    batchOperations.push({
                        type: "update",
                        collection: "sales",
                        id: saleDoc.id,
                        data: {
                            items: newItems,
                            productIds: newProductIds
                        },
                        statsChange: { oldSale, newSale },
                    })
                }
            })

            // Delete Sources
            sources.forEach(source => {
                batchOperations.push({
                    type: "update",
                    collection: "products",
                    id: source.id,
                    data: {
                        isDeleted: true,
                        deletedAt: new Date(),
                        deletionReason: `Merged into ${target.name} (${target.id})`,
                        stock: 0
                    }
                })
            })

            await commitMergeOperations(batchOperations)

            toast({
                title: "Birleştirme Başarılı",
                description: `${totalStockAdded} stok ve ${salesUpdatedCount} satış kaydı aktarıldı.`
            })

            setSelectedChildIds(new Set()) // Reset selection
            setDryRunOpen(false)

        } catch (error: any) {
            console.error(error)
            toast({ title: "Birleştirme Hatası", description: error.message, variant: "destructive" })
        } finally {
            setIsExecuting(false)
        }
    }

    if (!isAdmin) return <div className="p-8 text-center text-muted-foreground">Yetkisiz erişim.</div>

    return (
        <div className="container mx-auto py-6 h-[calc(100vh-4rem)] flex flex-col">
            <div className="py-6 space-y-2 shrink-0">
                <h1 className="text-3xl font-bold tracking-tight">Gelişmiş Ürün Yöneticisi</h1>
                <p className="text-muted-foreground text-lg">
                    Bölünmüş ürünleri yönetin, ağırlık etiketleyin ve kopyaları birleştirin.
                </p>
            </div>

            <div className="grid grid-cols-12 gap-6 flex-1 min-h-0">
                {/* SIDEBAR: Parents */}
                <Card className="col-span-4 flex flex-col h-full border-r rounded-none rounded-l-lg">
                    <CardHeader className="py-4 px-4 border-b">
                        <CardTitle className="text-lg">Ana Ürünler</CardTitle>
                        <div className="relative mt-2">
                            <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                            <Input
                                placeholder="Ürün ara..."
                                className="pl-8"
                                value={searchTerm}
                                onChange={e => setSearchTerm(e.target.value)}
                            />
                        </div>
                    </CardHeader>
                    <CardContent className="flex-1 p-0 overflow-hidden">
                        <ScrollArea className="h-full">
                            <div className="flex flex-col">
                                {parentProducts.map(parent => (
                                    <button
                                        key={parent.id}
                                        onClick={() => {
                                            setSelectedParentId(parent.id)
                                            setSelectedChildIds(new Set())
                                        }}
                                        className={`p-4 text-left border-b hover:bg-muted/50 transition-colors flex justify-between items-center
                                            ${selectedParentId === parent.id ? "bg-primary/5 border-l-4 border-l-primary" : ""}
                                        `}
                                    >
                                        <div className="truncate pr-2">
                                            <div className="font-medium truncate">{parent.name}</div>
                                            <div className="text-xs text-muted-foreground">Stok: {parent.stock} {parent.unit}</div>
                                        </div>
                                        {/* Child count badge could go here if pre-calculated */}
                                    </button>
                                ))}
                                {parentProducts.length === 0 && (
                                    <div className="p-8 text-center text-muted-foreground text-sm">
                                        Ürün bulunamadı.
                                    </div>
                                )}
                            </div>
                        </ScrollArea>
                    </CardContent>
                </Card>

                {/* MAIN: Children */}
                <Card className="col-span-8 flex flex-col h-full border-l-0 rounded-none rounded-r-lg bg-muted/10">
                    <CardHeader className="py-4 px-6 border-b bg-background">
                        <div className="flex justify-between items-center">
                            <div>
                                <CardTitle className="text-lg">
                                    {selectedParent ? selectedParent.name : "Bir ürün seçin"}
                                </CardTitle>
                                {selectedParent && (
                                    <CardDescription>
                                        Alt Ürünler (Varyantlar)
                                    </CardDescription>
                                )}
                            </div>
                            {selectedChildIds.size >= 2 && (
                                <Button
                                    onClick={prepareMerge}
                                    className="bg-indigo-600 hover:bg-indigo-700 text-white"
                                >
                                    <Merge className="w-4 h-4 mr-2" />
                                    {selectedChildIds.size} Ürünü Birleştir
                                </Button>
                            )}
                        </div>
                    </CardHeader>
                    <CardContent className="flex-1 p-0 overflow-hidden bg-background">
                        {selectedParentId ? (
                            <ScrollArea className="h-full">
                                <div className="p-6 space-y-4">
                                    {childProducts.length === 0 ? (
                                        <div className="text-center p-12 text-muted-foreground">
                                            Bu ürüne ait bölünmüş parça (alt ürün) bulunamadı.
                                        </div>
                                    ) : (
                                        childProducts.map(child => (
                                            <div key={child.id} className="group flex items-center gap-4 p-4 border rounded-lg hover:border-primary/50 transition-all bg-card shadow-sm">
                                                <Checkbox
                                                    checked={selectedChildIds.has(child.id)}
                                                    onCheckedChange={(c) => handleSelectChild(child.id, !!c)}
                                                />

                                                {/* Image */}
                                                <div className="w-12 h-12 bg-muted rounded-md border shrink-0 overflow-hidden">
                                                    {child.imageUrl ? (
                                                        <img src={child.imageUrl} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                                    ) : (
                                                        <div className="w-full h-full flex items-center justify-center text-muted-foreground text-xs">Yok</div>
                                                    )}
                                                </div>

                                                {/* Info */}
                                                <div className="flex-1 min-w-0">
                                                    <div className="font-medium text-base truncate" title={child.name}>
                                                        {child.name}
                                                    </div>
                                                    <div className="flex items-center gap-2 text-xs text-muted-foreground mt-1">
                                                        <Badge variant="outline" className="font-mono">
                                                            {child.barcode || "NO BARCODE"}
                                                        </Badge>
                                                        <span>•</span>
                                                        <span>Stok: <strong className="text-foreground">{child.stock}</strong></span>
                                                        <span>•</span>
                                                        <span>Fiyat: <strong>{child.salePrice}₺</strong></span>
                                                    </div>
                                                </div>

                                                {/* Weight Tag */}
                                                <div className="shrink-0 flex flex-col items-end gap-2">
                                                    {child.weight ? (
                                                        <Badge variant="secondary" className="text-sm px-3 py-1 bg-green-100 text-green-800 hover:bg-green-200">
                                                            {child.weight} kg
                                                        </Badge>
                                                    ) : (
                                                        <div className="flex items-center gap-1">
                                                            <span className="text-xs text-red-500 mr-2 flex items-center gap-1">
                                                                <AlertTriangle className="w-3 h-3" />
                                                                Ağırlık Yok
                                                            </span>
                                                            <Button
                                                                size="sm"
                                                                variant="outline"
                                                                className="h-7 text-xs"
                                                                onClick={() => prepareWeightUpdate(child, 0.5)}
                                                            >
                                                                0.5kg
                                                            </Button>
                                                            <Button
                                                                size="sm"
                                                                variant="outline"
                                                                className="h-7 text-xs"
                                                                onClick={() => prepareWeightUpdate(child, 1)}
                                                            >
                                                                1kg
                                                            </Button>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                            </ScrollArea>
                        ) : (
                            <div className="h-full flex flex-col items-center justify-center text-muted-foreground">
                                <ArrowLeft className="w-8 h-8 mb-2 opacity-20" />
                                <p>Soldan bir ana ürün seçin</p>
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>

            {/* DRY RUN DIALOG */}
            <Dialog open={dryRunOpen} onOpenChange={setDryRunOpen}>
                <DialogContent className="max-w-2xl">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Calculator className="w-5 h-5 text-indigo-600" />
                            İşlem Önizlemesi (Dry Run)
                        </DialogTitle>
                        <DialogDescription>
                            Aşağıdaki işlemler gerçekleşecektir. Lütfen dikkatlice kontrol edin.
                        </DialogDescription>
                    </DialogHeader>

                    <ScrollArea className="max-h-[300px] border rounded-md bg-muted/50 p-4">
                        <div className="space-y-4">
                            {dryRunActions.map((action, idx) => (
                                <div key={idx} className="flex gap-3 text-sm border-b pb-3 last:border-0 last:pb-0">
                                    {action.type === "UPDATE_WEIGHT" && (
                                        <>
                                            <Scale className="w-4 h-4 text-orange-500 mt-0.5 shrink-0" />
                                            <div>
                                                <div className="font-semibold text-foreground">Ağırlık Güncellemesi</div>
                                                <div>Ürün: <strong>{action.productName}</strong></div>
                                                <div className="text-muted-foreground">
                                                    {action.oldWeight ? `${action.oldWeight}kg` : "Yok"} <ArrowRight className="inline w-3 h-3 mx-1" /> <strong className="text-green-600">{action.newWeight}kg</strong>
                                                </div>
                                            </div>
                                        </>
                                    )}
                                    {action.type === "MERGE" && (
                                        <>
                                            <Merge className="w-4 h-4 text-indigo-500 mt-0.5 shrink-0" />
                                            <div>
                                                <div className="font-semibold text-foreground">Birleştirme (Aktarım)</div>
                                                <div className="grid grid-cols-[auto,1fr] gap-x-2 gap-y-1">
                                                    <span className="text-muted-foreground">Kaynak:</span>
                                                    <span>{action.sourceName}</span>

                                                    <span className="text-muted-foreground">Hedef:</span>
                                                    <span>{action.targetName}</span>

                                                    <span className="text-muted-foreground">Aktarılacak:</span>
                                                    <span>{action.stockToTransfer} Stok + Tüm Satış Geçmişi</span>
                                                </div>
                                            </div>
                                        </>
                                    )}
                                    {action.type === "DELETE" && (
                                        <>
                                            <Trash2 className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
                                            <div>
                                                <div className="font-semibold text-red-600">Silme</div>
                                                <div>Ürün: <strong>{action.productName}</strong></div>
                                                <div className="text-xs text-muted-foreground">Birleştirme sonrası temizlik.</div>
                                            </div>
                                        </>
                                    )}
                                </div>
                            ))}
                        </div>
                    </ScrollArea>

                    <DialogFooter>
                        <Button variant="outline" onClick={() => setDryRunOpen(false)}>İptal</Button>
                        <Button
                            onClick={() => pendingExecution && pendingExecution()}
                            disabled={isExecuting}
                            className="bg-green-600 hover:bg-green-700"
                        >
                            {isExecuting ? (
                                <>
                                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                    İşleniyor...
                                </>
                            ) : (
                                <>
                                    <CheckCircle2 className="w-4 h-4 mr-2" />
                                    Onayla ve Uygula
                                </>
                            )}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}
