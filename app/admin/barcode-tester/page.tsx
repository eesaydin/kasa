"use client";

import { useState } from "react";
import { queryDocuments } from "@/lib/firebase/db";
import { COLLECTIONS } from "@/lib/constants";
import { where, doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Search, RotateCcw, Loader2, ScanBarcode } from "lucide-react";
import { Product } from "@/types";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { normalizeIdentifier } from "@/lib/search";

export default function BarcodeTesterPage() {
    const [barcode, setBarcode] = useState("");
    const [products, setProducts] = useState<Product[]>([]);
    const [loading, setLoading] = useState(false);
    const [hasSearched, setHasSearched] = useState(false);
    const router = useRouter();
    const { toast } = useToast();

    const handleSearch = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        const barcodeQuery = normalizeIdentifier(barcode) || barcode.trim();
        if (!barcodeQuery) return;

        setLoading(true);
        setHasSearched(false);
        setProducts([]);

        try {
            const results = await queryDocuments<Product>(COLLECTIONS.PRODUCTS, [
                where("barcode", "==", barcodeQuery)
            ]);

            setProducts(results);
        } catch (error) {
            console.error("Error searching barcode:", error);
            toast({
                variant: "destructive",
                title: "Hata",
                description: "Barkod aranırken bir sorun oluştu."
            });
        } finally {
            setLoading(false);
            setHasSearched(true);
        }
    };

    const handleRestore = async (productId: string) => {
        try {
            const productRef = doc(db, COLLECTIONS.PRODUCTS, productId);
            await updateDoc(productRef, {
                isDeleted: false,
                isArchived: false,
                deletionReason: null,
                deletedAt: null,
                deletedBy: null
            });

            toast({
                title: "Başarılı",
                description: "Ürün başarıyla geri yüklendi."
            });

            handleSearch();
        } catch (error) {
            console.error("Error restoring product:", error);
            toast({
                variant: "destructive",
                title: "Hata",
                description: "Ürün geri yüklenirken hata oluştu."
            });
        }
    };

    return (
        <div className="container mx-auto py-8 px-4 max-w-5xl">
            <div className="py-6 space-y-2">
                <h1 className="text-3xl font-bold tracking-tight">Barkod Kontrol Aracı</h1>
                <p className="text-muted-foreground text-lg">
                    Sistemdeki barkodları tara, silinmiş veya aktif tüm kayıtları gör.
                </p>
            </div>

            <Card className="mb-8">
                <CardHeader>
                    <CardTitle>Barkod Sorgula</CardTitle>
                    <CardDescription>
                        Aramak istediğiniz ürün barkodunu girin.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <form onSubmit={handleSearch} className="flex gap-4">
                        <div className="relative flex-1">
                            <ScanBarcode className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                            <Input
                                placeholder="Örn: 8698995011372"
                                value={barcode}
                                onChange={(e) => setBarcode(e.target.value)}
                                className="pl-9"
                                autoFocus
                            />
                        </div>
                        <Button type="submit" disabled={loading}>
                            {loading ? (
                                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                            ) : (
                                <Search className="h-4 w-4 mr-2" />
                            )}
                            Sorgula
                        </Button>
                    </form>
                </CardContent>
            </Card>

            {hasSearched && (
                <div className="space-y-4">
                    <h2 className="text-xl font-semibold flex items-center gap-2">
                        Sonuçlar
                        <Badge variant="outline">{products.length} Kayıt</Badge>
                    </h2>

                    {products.length === 0 ? (
                        <div className="text-center py-12 bg-muted/30 rounded-lg border border-dashed">
                            <p className="text-muted-foreground">Bu barkoda sahip hiçbir kayıt bulunamadı.</p>
                        </div>
                    ) : (
                        <div className="grid gap-4">
                            {products.map((product) => (
                                <Card key={product.id} className={`overflow-hidden ${product.isDeleted ? 'border-red-200 bg-red-50/50 dark:bg-red-950/10 dark:border-red-900' : 'border-green-200 bg-green-50/50 dark:bg-green-950/10 dark:border-green-900'}`}>
                                    <div className="flex flex-col md:flex-row md:items-center justify-between p-6 gap-4">
                                        <div className="flex-1 space-y-1">
                                            <div className="flex items-center gap-2">
                                                <h3 className="font-bold text-lg">{product.name}</h3>
                                                {product.isDeleted && <Badge variant="destructive">Silinmiş</Badge>}
                                                {product.isArchived && <Badge variant="secondary">Arşivlenmiş</Badge>}
                                                {!product.isDeleted && !product.isArchived && <Badge variant="outline" className="bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100 border-transparent">Aktif</Badge>}
                                            </div>
                                            <div className="text-sm text-muted-foreground font-mono">ID: {product.id}</div>
                                            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-2 text-sm">
                                                <div>
                                                    <span className="text-muted-foreground block text-xs">Fiyat</span>
                                                    <span className="font-medium">{product.salePrice?.toFixed(2)} ₺</span>
                                                </div>
                                                <div>
                                                    <span className="text-muted-foreground block text-xs">Stok</span>
                                                    <span className="font-medium">{product.stock} {product.unit}</span>
                                                </div>
                                                <div>
                                                    <span className="text-muted-foreground block text-xs">Oluşturulma</span>
                                                    <span className="font-medium">
                                                        {product.createdAt ? new Date((product.createdAt as any).seconds * 1000).toLocaleDateString('tr-TR') : '-'}
                                                    </span>
                                                </div>
                                                {product.isDeleted && (
                                                    <div>
                                                        <span className="text-muted-foreground block text-xs">Silinme Nedeni</span>
                                                        <span className="font-medium text-red-600 dark:text-red-400">
                                                            {product.deletionReason || "Belirtilmemiş"}
                                                        </span>
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-2">
                                            {product.isDeleted && (
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    className="border-blue-200 hover:bg-blue-100 hover:text-blue-700 dark:border-blue-800 dark:hover:bg-blue-900/50"
                                                    onClick={() => handleRestore(product.id)}
                                                >
                                                    <RotateCcw className="h-4 w-4 mr-2" />
                                                    Geri Yükle
                                                </Button>
                                            )}

                                            <Button
                                                size="sm"
                                                variant="outline"
                                                onClick={() => router.push(`/products/${product.id}`)}
                                            >
                                                Detay Git
                                            </Button>
                                        </div>
                                    </div>
                                    <div className="bg-muted/50 p-2 px-6 text-xs font-mono text-muted-foreground border-t flex items-center justify-between">
                                        <span>Raw Data Preview:</span>
                                        <span title="Birim Maliyet">Cost: {product.averageCost?.toFixed(2)}</span>
                                    </div>
                                </Card>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
