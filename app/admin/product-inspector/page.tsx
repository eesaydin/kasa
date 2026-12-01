'use client';

import { useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  collection,
  getDocs,
  doc,
  getDoc,
  query,
  where,
} from 'firebase/firestore';
import { db } from '@/lib/firebase/config';
import { useAuth } from '@/contexts/auth-context';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Loader2,
  AlertTriangle,
  Search,
  Package,
  ShoppingCart,
  TrendingUp,
  FileText,
  RefreshCw,
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import {
  Product,
  Purchase,
  Sale,
  Log,
  Refund,
  Supplier
} from '@/types';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

interface ProductInspectorData {
  product: Product | null;
  purchases: Purchase[];
  sales: Sale[];
  logs: Log[];
  refunds: Refund[];
  suppliers: Map<string, Supplier>;
}

function toDate(value: any): Date {
  if (!value) return new Date();
  if (value instanceof Date) return value;
  if (typeof value.toDate === 'function') return value.toDate();
  if (typeof value.seconds === 'number') return new Date(value.seconds * 1000);
  if (typeof value === 'string') return new Date(value);
  return new Date();
}

function getRefundDate(refund: Refund): Date {
  return toDate(refund.refundedAt || refund.timestamp);
}

function getRefundItemAmount(item: Refund['items'][number]): number {
  return item.total ?? item.refundAmount ?? 0;
}

function getRefundPaymentLabel(refund: Refund): string {
  const paymentType = refund.originalSale?.paymentType || refund.refundMethod;
  if (paymentType === 'cash') return 'Nakit';
  if (paymentType === 'card') return 'Kart';
  if (paymentType === 'credit') return 'Veresiye';
  return 'Bilinmeyen';
}

function getRefundSaleId(refund: Refund): string {
  return refund.saleId || refund.originalSaleId || '-';
}

export default function ProductInspectorPage() {
  const router = useRouter();
  const { userProfile } = useAuth();
  const { toast } = useToast();

  const [productId, setProductId] = useState('');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<ProductInspectorData | null>(null);
  const [searched, setSearched] = useState(false);

  // Calculate statistics - MUST be called before any conditional returns
  const stats = useMemo(() => {
    if (!data || !data.product) return null;

    // Detailed breakdowns for each calculation
    const purchaseBreakdown: Array<{ id: string; date: Date; quantity: number; supplier: string }> = [];
    const salesBreakdown: Array<{ id: string; date: Date; quantity: number; revenue: number; cost: number; profit: number }> = [];
    const revenueBreakdown: Array<{ id: string; date: Date; amount: number }> = [];
    const costBreakdown: Array<{ id: string; date: Date; amount: number }> = [];
    const refundBreakdown: Array<{ id: string; date: Date; amount: number }> = [];

    // Calculate purchases with breakdown
    const totalPurchased = data.purchases.reduce((sum, purchase) => {
      const purchaseTotal = purchase.items.reduce((itemSum, item) => {
        const timestamp = purchase.timestamp instanceof Date
          ? purchase.timestamp
          : new Date(purchase.timestamp.seconds * 1000);
        const supplier = data.suppliers.get(purchase.supplierId);

        purchaseBreakdown.push({
          id: purchase.id,
          date: timestamp,
          quantity: item.quantity,
          supplier: supplier?.name || 'Bilinmiyor'
        });

        return itemSum + item.quantity;
      }, 0);
      return sum + purchaseTotal;
    }, 0);

    // Calculate sales with detailed breakdown
    const totalSold = data.sales.reduce((sum, sale) => {
      const saleTotal = sale.items.reduce((itemSum, item) => {
        const timestamp = sale.timestamp instanceof Date
          ? sale.timestamp
          : new Date(sale.timestamp.seconds * 1000);
        const itemCost = item.quantity * item.unitCost;
        const itemProfit = item.subtotal - itemCost;

        salesBreakdown.push({
          id: sale.id,
          date: timestamp,
          quantity: item.quantity,
          revenue: item.subtotal,
          cost: itemCost,
          profit: itemProfit
        });

        return itemSum + item.quantity;
      }, 0);
      return sum + saleTotal;
    }, 0);

    // Calculate revenue with breakdown
    const totalRevenue = data.sales.reduce((sum, sale) => {
      const saleRevenue = sale.items.reduce((itemSum, item) => {
        const timestamp = sale.timestamp instanceof Date
          ? sale.timestamp
          : new Date(sale.timestamp.seconds * 1000);

        revenueBreakdown.push({
          id: sale.id,
          date: timestamp,
          amount: item.subtotal
        });

        return itemSum + item.subtotal;
      }, 0);
      return sum + saleRevenue;
    }, 0);

    // Calculate cost with breakdown
    const totalCost = data.sales.reduce((sum, sale) => {
      const saleCost = sale.items.reduce((itemSum, item) => {
        const timestamp = sale.timestamp instanceof Date
          ? sale.timestamp
          : new Date(sale.timestamp.seconds * 1000);
        const itemCost = item.quantity * item.unitCost;

        costBreakdown.push({
          id: sale.id,
          date: timestamp,
          amount: itemCost
        });

        return itemSum + itemCost;
      }, 0);
      return sum + saleCost;
    }, 0);

    const totalProfit = totalRevenue - totalCost;

    // Calculate refunds with breakdown
    const totalRefunded = data.refunds.reduce((sum, refund) => {
      const refundTotal = refund.items
        .filter(item => item.productId === data.product?.id)
        .reduce((itemSum, item) => {
          const timestamp = getRefundDate(refund);
          const amount = getRefundItemAmount(item);

          refundBreakdown.push({
            id: refund.id,
            date: timestamp,
            amount
          });

          return itemSum + amount;
        }, 0);
      return sum + refundTotal;
    }, 0);

    return {
      totalPurchased,
      totalSold,
      totalRevenue,
      totalCost,
      totalProfit,
      totalRefunded,
      profitMargin: totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0,
      // Breakdowns for detailed view
      purchaseBreakdown,
      salesBreakdown,
      revenueBreakdown,
      costBreakdown,
      refundBreakdown,
    };
  }, [data]);

  const isAdmin = userProfile?.role === 'admin';

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <Card className="p-8 text-center max-w-md">
          <AlertTriangle className="h-12 w-12 text-destructive mx-auto mb-4" />
          <p className="text-lg font-semibold text-foreground mb-2">Erişim Engellendi</p>
          <p className="text-muted-foreground mb-4">
            Bu sayfa sadece admin kullanıcıları için erişilebilir
          </p>
          <Button onClick={() => router.push('/')}>Ana Sayfaya Dön</Button>
        </Card>
      </div>
    );
  }

  const fetchProductData = async () => {
    if (!productId.trim()) {
      toast({
        title: 'Hata',
        description: 'Lütfen bir ürün ID\'si girin',
        variant: 'destructive',
      });
      return;
    }

    setLoading(true);
    setSearched(true);

    try {
      // Fetch product
      const productRef = doc(db, 'products', productId.trim());
      const productSnap = await getDoc(productRef);

      if (!productSnap.exists()) {
        setData(null);
        toast({
          title: 'Ürün Bulunamadı',
          description: 'Bu ID\'ye sahip bir ürün bulunamadı',
          variant: 'destructive',
        });
        setLoading(false);
        return;
      }

      const product = { id: productSnap.id, ...productSnap.data() } as Product;

      // Fetch all purchases
      const normalizedProductId = productId.trim();

      const purchasesSnap = await getDocs(query(
        collection(db, 'purchases'),
        where('productIds', 'array-contains', normalizedProductId)
      ));
      const allPurchases = purchasesSnap.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Purchase[];

      // Filter purchases that contain this product
      const productPurchases = allPurchases
        .map(purchase => ({
          ...purchase,
          items: purchase.items.filter(item => item.productId === normalizedProductId)
        }))
        .filter(purchase => purchase.items.length > 0);

      // Fetch all sales
      const salesSnap = await getDocs(query(
        collection(db, 'sales'),
        where('productIds', 'array-contains', normalizedProductId)
      ));
      const allSales = salesSnap.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Sale[];

      // Filter sales that contain this product
      const productSales = allSales
        .map(sale => ({
          ...sale,
          items: sale.items.filter(item => item.productId === normalizedProductId)
        }))
        .filter(sale => sale.items.length > 0);

      // Fetch logs related to this product
      const logsSnap = await getDocs(query(
        collection(db, 'logs'),
        where('metadata.productId', '==', normalizedProductId)
      ));
      const allLogs = logsSnap.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Log[];

      const productLogs = allLogs;

      // Fetch refunds related to this product
      const refundsSnap = await getDocs(query(
        collection(db, 'refunds'),
        where('productIds', 'array-contains', normalizedProductId)
      ));
      const allRefunds = refundsSnap.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Refund[];

      // Filter refunds that contain this product
      const productRefunds = allRefunds.filter(refund =>
        refund.items.some(item => item.productId === normalizedProductId)
      );

      // Fetch all suppliers for reference
      const suppliersRef = collection(db, 'suppliers');
      const suppliersSnap = await getDocs(suppliersRef);
      const suppliersMap = new Map<string, Supplier>();
      suppliersSnap.docs.forEach(doc => {
        suppliersMap.set(doc.id, { id: doc.id, ...doc.data() } as Supplier);
      });

      setData({
        product,
        purchases: productPurchases,
        sales: productSales,
        logs: productLogs,
        refunds: productRefunds,
        suppliers: suppliersMap,
      });

      toast({
        title: 'Başarılı',
        description: `${product.name} için tüm veriler yüklendi`,
      });
    } catch (error) {
      console.error('Veri çekme hatası:', error);
      toast({
        title: 'Hata',
        description: 'Veriler yüklenirken bir hata oluştu',
        variant: 'destructive',
      });
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      fetchProductData();
    }
  };

  return (
    <div className="min-h-screen bg-background p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="py-6 space-y-2">
          <h1 className="text-3xl font-bold tracking-tight">Ürün İnceleme Aracı</h1>
          <p className="text-muted-foreground text-lg">
            Bir ürün ID'si girerek tüm geçmiş verilerini inceleyin
          </p>
        </div>

        {/* Search Input */}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Ürün Ara</CardTitle>
            <CardDescription>
              Ürün ID'sini girin ve tüm geçmiş verilerini görüntüleyin
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex gap-3">
              <div className="flex-1">
                <Label htmlFor="productId" className="mb-2 block">
                  Ürün ID
                </Label>
                <Input
                  id="productId"
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  onKeyPress={handleKeyPress}
                  placeholder="Örn: KidIEOlimxe1hhSZSuOK"
                  disabled={loading}
                  className="font-mono"
                />
              </div>
              <div className="flex items-end">
                <Button
                  onClick={fetchProductData}
                  disabled={loading}
                  size="lg"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Yükleniyor...
                    </>
                  ) : (
                    <>
                      <Search className="w-4 h-4 mr-2" />
                      Ara
                    </>
                  )}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* No Results */}
        {searched && !loading && !data && (
          <Alert className="mb-6 border-destructive bg-destructive/10">
            <AlertTriangle className="h-5 w-5 text-destructive" />
            <AlertDescription className="text-destructive font-semibold">
              Bu ID'ye sahip bir ürün bulunamadı. Lütfen doğru ID'yi girdiğinizden emin olun.
            </AlertDescription>
          </Alert>
        )}

        {/* Results */}
        {data && data.product && (
          <div className="space-y-6">
            {/* Product Info Card */}
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Package className="w-6 h-6 text-primary" />
                    <div>
                      <CardTitle className="text-2xl">{data.product.name}</CardTitle>
                      <CardDescription className="font-mono text-xs mt-1">
                        ID: {data.product.id}
                      </CardDescription>
                    </div>
                  </div>
                  {data.product.imageUrl && (
                    <img
                      src={data.product.imageUrl}
                      alt={data.product.name}
                      className="w-20 h-20 object-cover rounded-lg border-2 border-border"
                      referrerPolicy="no-referrer"
                    />
                  )}
                </div>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="p-4 bg-muted rounded-lg">
                    <p className="text-xs text-muted-foreground mb-1">Kategori</p>
                    <p className="font-semibold">{data.product.category}</p>
                  </div>
                  <div className="p-4 bg-muted rounded-lg">
                    <p className="text-xs text-muted-foreground mb-1">Birim</p>
                    <p className="font-semibold">{data.product.unit}</p>
                  </div>
                  <div className="p-4 bg-muted rounded-lg">
                    <p className="text-xs text-muted-foreground mb-1">Mevcut Stok</p>
                    <p className="font-semibold text-lg">{data.product.stock}</p>
                  </div>
                  <div className="p-4 bg-muted rounded-lg">
                    <p className="text-xs text-muted-foreground mb-1">Barkod</p>
                    <p className="font-semibold font-mono text-sm">
                      {data.product.barcode || 'Yok'}
                    </p>
                  </div>
                  <div className="p-4 bg-muted rounded-lg">
                    <p className="text-xs text-muted-foreground mb-1">Alış Fiyatı (Ağırlıklı Ort.)</p>
                    <p className="font-semibold">₺{data.product.averageCost.toFixed(2)}</p>
                    {data.purchases.length > 0 && (
                      <details className="text-xs mt-2">
                        <summary className="cursor-pointer text-primary hover:underline">
                          Nasıl Hesaplandı? ({data.purchases.length} kayıtlı alış)
                        </summary>
                        <div className="mt-2 max-h-64 overflow-y-auto space-y-1 p-2 bg-background rounded border border-border">
                          {/* Uyarı */}
                          <div className="bg-yellow-50 dark:bg-yellow-950 border border-yellow-200 dark:border-yellow-800 p-2 rounded mb-3">
                            <div className="text-xs font-semibold text-yellow-800 dark:text-yellow-200 mb-1">
                              Önemli Bilgi
                            </div>
                            <div className="text-xs text-yellow-700 dark:text-yellow-300">
                              Bu ürünün kayıtlı alış fiyatı <span className="font-bold">₺{data.product.averageCost.toFixed(2)}</span>.
                              Aşağıda sadece <span className="font-bold">veritabanında bulunan {data.purchases.length} alış kaydı</span> gösteriliyor.
                              Eğer bu rakam farklıysa, muhtemelen bazı eski alışlar silinmiş veya stok düzeltmesi yapılmış.
                            </div>
                          </div>

                          {/* Her alış detayı */}
                          <div className="font-semibold mb-2 pb-2 border-b-2 border-primary">
                            Veritabanındaki Tüm Alışlar:
                          </div>
                          {data.purchases.map((purchase, idx) => {
                            const item = purchase.items[0];
                            const timestamp = purchase.timestamp instanceof Date
                              ? purchase.timestamp
                              : new Date(purchase.timestamp.seconds * 1000);
                            const totalCost = item.quantity * item.unitCost;
                            return (
                              <div key={idx} className="text-xs border-b border-border pb-1 mb-1">
                                <div className="flex justify-between">
                                  <span className="text-muted-foreground">
                                    {timestamp.toLocaleDateString('tr-TR')} {timestamp.toLocaleTimeString('tr-TR')}
                                  </span>
                                  <span className="font-semibold">₺{item.unitCost.toFixed(2)}/birim</span>
                                </div>
                                <div className="flex justify-between text-xs text-muted-foreground ml-2">
                                  <span>{item.quantity} {data.product?.unit} × ₺{item.unitCost.toFixed(2)}</span>
                                  <span className="font-semibold">= ₺{totalCost.toFixed(2)}</span>
                                </div>
                              </div>
                            );
                          })}

                          {/* Hesaplama */}
                          <div className="mt-3 pt-3 border-t-2 border-primary space-y-2">
                            <div className="font-semibold text-foreground">Bu Alışlara Göre Hesaplama:</div>
                            {(() => {
                              let totalQuantity = 0;
                              let totalValue = 0;
                              const calculations: string[] = [];

                              data.purchases.forEach((purchase, idx) => {
                                const item = purchase.items[0];
                                totalQuantity += item.quantity;
                                const itemTotal = item.quantity * item.unitCost;
                                totalValue += itemTotal;
                                calculations.push(`(${item.quantity} × ₺${item.unitCost.toFixed(2)})`);
                              });

                              const calculatedAverage = totalQuantity > 0 ? totalValue / totalQuantity : 0;
                              const isDifferent = Math.abs(calculatedAverage - data.product.averageCost) > 0.01;

                              // Gerçek hesaplama: Mevcut averageCost'u elde etmek için ters hesaplama
                              // averageCost = (oldStock * oldAvgCost + purchases_total_value) / (oldStock + purchases_total_qty)
                              // Buradan oldStock * oldAvgCost bulabiliriz:
                              // oldStock * oldAvgCost = (averageCost * total_stock) - purchases_total_value
                              const currentStock = data.product.stock;
                              const currentAvgCost = data.product.averageCost;

                              // Satılan toplam miktar
                              const totalSoldQty = data.sales.reduce((sum, sale) =>
                                sum + sale.items.reduce((itemSum, item) => itemSum + item.quantity, 0), 0
                              );

                              // Teorik toplam stok (eğer hiç satış olmasaydı)
                              const theoreticalStock = currentStock + totalSoldQty;

                              // Toplam stok değeri
                              const totalStockValue = theoreticalStock * currentAvgCost;

                              // Alışlardan gelen değer
                              const purchasesValue = totalValue;

                              // Başlangıç stoğunun değeri (alışlardan önce)
                              const initialStockValue = totalStockValue - purchasesValue;
                              const initialStockQty = theoreticalStock - totalQuantity;
                              const initialAvgCost = initialStockQty > 0 ? initialStockValue / initialStockQty : 0;

                              return (
                                <>
                                  <div className="text-xs p-2 bg-muted rounded">
                                    <div className="mb-1">
                                      <span className="text-muted-foreground">Toplam Değer = </span>
                                      <span className="font-mono text-xs">{calculations.join(' + ')}</span>
                                    </div>
                                    <div className="font-semibold text-primary">
                                      = ₺{totalValue.toFixed(2)}
                                    </div>
                                  </div>

                                  <div className="text-xs p-2 bg-muted rounded">
                                    <div className="text-muted-foreground">Toplam Miktar = {totalQuantity} {data.product.unit}</div>
                                  </div>

                                  <div className="text-xs p-2 bg-blue-50 dark:bg-blue-950 rounded border border-blue-200 dark:border-blue-800">
                                    <div className="font-semibold mb-1">Bu Kayıtlara Göre Ortalama:</div>
                                    <div className="font-mono">
                                      ₺{totalValue.toFixed(2)} ÷ {totalQuantity} = <span className="font-bold text-blue-600">₺{calculatedAverage.toFixed(2)}</span>
                                    </div>
                                  </div>

                                  {isDifferent && (
                                    <div className="text-xs p-2 bg-red-50 dark:bg-red-950 rounded border border-red-200 dark:border-red-800">
                                      <div className="font-semibold text-red-700 dark:text-red-300 mb-2">
                                        Fark Tespit Edildi!
                                      </div>
                                      <div className="text-red-600 dark:text-red-400 mb-1">
                                        Sistemdeki kayıtlı değer: <span className="font-bold">₺{data.product.averageCost.toFixed(2)}</span>
                                      </div>
                                      <div className="text-red-600 dark:text-red-400 mb-3">
                                        Bu alışlara göre değer: <span className="font-bold">₺{calculatedAverage.toFixed(2)}</span>
                                      </div>

                                      <div className="bg-orange-50 dark:bg-orange-950 border border-orange-300 dark:border-orange-700 p-2 rounded mb-2">
                                        <div className="font-semibold text-orange-800 dark:text-orange-200 mb-1">
                                          GERÇEK HESAPLAMA (Ters Mühendislik)
                                        </div>
                                        <div className="text-orange-700 dark:text-orange-300 space-y-1">
                                          <div>Mevcut Stok: <span className="font-bold">{currentStock} {data.product.unit}</span></div>
                                          <div>Toplam Satılan: <span className="font-bold">{totalSoldQty} {data.product.unit}</span></div>
                                          <div>Teorik Toplam Stok: <span className="font-bold">{theoreticalStock} {data.product.unit}</span></div>
                                          <div className="border-t border-orange-300 dark:border-orange-700 pt-1 mt-1">
                                            <strong>Başlangıç Stoku (alışlardan önce):</strong>
                                          </div>
                                          <div>Miktar: <span className="font-bold">{initialStockQty} {data.product.unit}</span></div>
                                          {initialStockQty > 0 && (
                                            <>
                                              <div>Ortalama Maliyet: <span className="font-bold">₺{initialAvgCost.toFixed(2)}/birim</span></div>
                                              <div>Toplam Değer: <span className="font-bold">₺{initialStockValue.toFixed(2)}</span></div>
                                            </>
                                          )}
                                          <div className="border-t border-orange-300 dark:border-orange-700 pt-1 mt-1">
                                            <strong>Ağırlıklı Ortalama Formülü:</strong>
                                          </div>
                                          <div className="font-mono text-xs bg-orange-100 dark:bg-orange-900 p-1 rounded">
                                            ({initialStockQty} × ₺{initialAvgCost.toFixed(2)}) + {calculations.join(' + ')}
                                          </div>
                                          <div className="font-mono text-xs">
                                            ─────────────────────────────
                                          </div>
                                          <div className="font-mono text-xs">
                                            {initialStockQty} + {totalQuantity}
                                          </div>
                                          <div className="mt-1">
                                            = <span className="font-bold">(₺{initialStockValue.toFixed(2)} + ₺{purchasesValue.toFixed(2)}) / {theoreticalStock}</span>
                                          </div>
                                          <div className="mt-1">
                                            = <span className="font-bold text-lg">₺{currentAvgCost.toFixed(2)}</span> 
                                          </div>
                                        </div>
                                      </div>

                                      <div className="text-red-600 dark:text-red-400 mt-2">
                                        <strong>Sonuç:</strong> Bu ürünün {initialStockQty > 0 ? `başlangıçta ${initialStockQty} ${data.product.unit} stoğu vardı (₺${initialAvgCost.toFixed(2)}/birim ortalama ile). ` : ''}
                                        Veritabanında sadece {totalQuantity} {data.product.unit} alış kaydı var ama sistem toplam {theoreticalStock} {data.product.unit}'lik stok hesabı yapıyor.
                                      </div>
                                    </div>
                                  )}

                                  {!isDifferent && (
                                    <div className="text-xs p-2 bg-green-50 dark:bg-green-950 rounded border border-green-200 dark:border-green-800">
                                      <div className="font-semibold text-green-700 dark:text-green-300">
                                        Hesaplama Doğru!
                                      </div>
                                      <div className="text-green-600 dark:text-green-400">
                                        Sistemdeki değer ile alışlardan hesaplanan değer aynı.
                                      </div>
                                    </div>
                                  )}
                                </>
                              );
                            })()}
                          </div>
                        </div>
                      </details>
                    )}
                  </div>
                  <div className="p-4 bg-muted rounded-lg">
                    <p className="text-xs text-muted-foreground mb-1">Satış Fiyatı</p>
                    <p className="font-semibold">₺{data.product.salePrice.toFixed(2)}</p>
                  </div>
                  <div className="p-4 bg-muted rounded-lg">
                    <p className="text-xs text-muted-foreground mb-1">Min. Stok</p>
                    <p className="font-semibold">{data.product.minStockLevel || 'Yok'}</p>
                  </div>
                  <div className="p-4 bg-muted rounded-lg">
                    <p className="text-xs text-muted-foreground mb-1">Durum</p>
                    <Badge variant={data.product.isArchived ? 'destructive' : 'default'}>
                      {data.product.isArchived ? 'Arşivlenmiş' : 'Aktif'}
                    </Badge>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Statistics */}
            {stats && (
              <>
                <Card className="p-6 bg-gradient-to-r from-primary/10 to-primary/5 border-primary/20">
                  <h3 className="text-lg font-semibold text-foreground mb-4">
                    Kapsamlı İstatistikler
                  </h3>
                  <p className="text-sm text-muted-foreground mb-2">
                    Tüm rakamların detaylı hesaplamalarını görmek için "Hesaplama Detayı" linklerine tıklayın
                  </p>
                </Card>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {/* Total Purchases */}
                  <Card className="p-4">
                    <p className="text-xs text-muted-foreground mb-1">Toplam Alım</p>
                    <p className="text-2xl font-bold">{stats.totalPurchased}</p>
                    <p className="text-xs text-muted-foreground mb-2">{data.product.unit}</p>
                    {stats.purchaseBreakdown.length > 0 && (
                      <details className="text-xs mt-2">
                        <summary className="cursor-pointer text-primary hover:underline">
                          Hesaplama Detayı ({stats.purchaseBreakdown.length} alım)
                        </summary>
                        <div className="mt-2 max-h-48 overflow-y-auto space-y-1 p-2 bg-muted rounded">
                          {stats.purchaseBreakdown.map((item, idx) => (
                            <div key={idx} className="flex justify-between text-xs border-b border-border pb-1">
                              <span className="text-muted-foreground">
                                {item.date.toLocaleDateString('tr-TR')} - {item.supplier}
                              </span>
                              <span className="font-semibold">+{item.quantity}</span>
                            </div>
                          ))}
                          <div className="flex justify-between font-bold pt-1 border-t-2 border-primary">
                            <span>Toplam:</span>
                            <span>{stats.totalPurchased}</span>
                          </div>
                        </div>
                      </details>
                    )}
                  </Card>

                  {/* Total Sold */}
                  <Card className="p-4">
                    <p className="text-xs text-muted-foreground mb-1">Toplam Satış</p>
                    <p className="text-2xl font-bold">{stats.totalSold}</p>
                    <p className="text-xs text-muted-foreground mb-2">{data.product.unit}</p>
                    {stats.salesBreakdown.length > 0 && (
                      <details className="text-xs mt-2">
                        <summary className="cursor-pointer text-primary hover:underline">
                          Hesaplama Detayı ({stats.salesBreakdown.length} satış)
                        </summary>
                        <div className="mt-2 max-h-48 overflow-y-auto space-y-1 p-2 bg-muted rounded">
                          {stats.salesBreakdown.map((item, idx) => (
                            <div key={idx} className="flex justify-between text-xs border-b border-border pb-1">
                              <span className="text-muted-foreground">
                                {item.date.toLocaleDateString('tr-TR')}
                              </span>
                              <span className="font-semibold">+{item.quantity}</span>
                            </div>
                          ))}
                          <div className="flex justify-between font-bold pt-1 border-t-2 border-primary">
                            <span>Toplam:</span>
                            <span>{stats.totalSold}</span>
                          </div>
                        </div>
                      </details>
                    )}
                  </Card>

                  {/* Total Revenue */}
                  <Card className="p-4">
                    <p className="text-xs text-muted-foreground mb-1">Toplam Ciro</p>
                    <p className="text-2xl font-bold text-primary">
                      ₺{stats.totalRevenue.toFixed(2)}
                    </p>
                    {stats.revenueBreakdown.length > 0 && (
                      <details className="text-xs mt-2">
                        <summary className="cursor-pointer text-primary hover:underline">
                          Hesaplama Detayı ({stats.revenueBreakdown.length} satış)
                        </summary>
                        <div className="mt-2 max-h-48 overflow-y-auto space-y-1 p-2 bg-muted rounded">
                          {stats.revenueBreakdown.map((item, idx) => (
                            <div key={idx} className="flex justify-between text-xs border-b border-border pb-1">
                              <span className="text-muted-foreground">
                                {item.date.toLocaleDateString('tr-TR')}
                              </span>
                              <span className="font-semibold">₺{item.amount.toFixed(2)}</span>
                            </div>
                          ))}
                          <div className="flex justify-between font-bold pt-1 border-t-2 border-primary">
                            <span>Toplam:</span>
                            <span>₺{stats.totalRevenue.toFixed(2)}</span>
                          </div>
                        </div>
                      </details>
                    )}
                  </Card>

                  {/* Total Profit */}
                  <Card className="p-4">
                    <p className="text-xs text-muted-foreground mb-1">Toplam Kar</p>
                    <p className={`text-2xl font-bold ${stats.totalProfit >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                      ₺{stats.totalProfit.toFixed(2)}
                    </p>
                    <p className="text-xs text-muted-foreground mb-2">
                      %{stats.profitMargin.toFixed(1)} marj
                    </p>
                    {stats.salesBreakdown.length > 0 && (
                      <details className="text-xs mt-2">
                        <summary className="cursor-pointer text-primary hover:underline">
                          Hesaplama Detayı ({stats.salesBreakdown.length} satış)
                        </summary>
                        <div className="mt-2 max-h-48 overflow-y-auto space-y-1 p-2 bg-muted rounded">
                          {stats.salesBreakdown.map((item, idx) => (
                            <div key={idx} className="text-xs border-b border-border pb-1">
                              <div className="flex justify-between">
                                <span className="text-muted-foreground">
                                  {item.date.toLocaleDateString('tr-TR')}
                                </span>
                                <span className={`font-semibold ${item.profit >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                                  ₺{item.profit.toFixed(2)}
                                </span>
                              </div>
                              <div className="text-xs text-muted-foreground ml-2">
                                Ciro: ₺{item.revenue.toFixed(2)} - Maliyet: ₺{item.cost.toFixed(2)}
                              </div>
                            </div>
                          ))}
                          <div className="flex justify-between font-bold pt-1 border-t-2 border-primary">
                            <span>Toplam Kar:</span>
                            <span className={stats.totalProfit >= 0 ? 'text-green-600' : 'text-red-600'}>
                              ₺{stats.totalProfit.toFixed(2)}
                            </span>
                          </div>
                          <div className="text-xs text-muted-foreground mt-1">
                            (₺{stats.totalRevenue.toFixed(2)} ciro - ₺{stats.totalCost.toFixed(2)} maliyet)
                          </div>
                        </div>
                      </details>
                    )}
                  </Card>

                  {/* Total Cost */}
                  <Card className="p-4 border-orange-200 dark:border-orange-900">
                    <p className="text-xs text-muted-foreground mb-1">Toplam Maliyet</p>
                    <p className="text-2xl font-bold text-orange-600">
                      ₺{stats.totalCost.toFixed(2)}
                    </p>
                    {stats.costBreakdown.length > 0 && (
                      <details className="text-xs mt-2">
                        <summary className="cursor-pointer text-primary hover:underline">
                          Hesaplama Detayı ({stats.costBreakdown.length} satış)
                        </summary>
                        <div className="mt-2 max-h-48 overflow-y-auto space-y-1 p-2 bg-muted rounded">
                          {stats.costBreakdown.map((item, idx) => (
                            <div key={idx} className="flex justify-between text-xs border-b border-border pb-1">
                              <span className="text-muted-foreground">
                                {item.date.toLocaleDateString('tr-TR')}
                              </span>
                              <span className="font-semibold">₺{item.amount.toFixed(2)}</span>
                            </div>
                          ))}
                          <div className="flex justify-between font-bold pt-1 border-t-2 border-orange-600">
                            <span>Toplam:</span>
                            <span>₺{stats.totalCost.toFixed(2)}</span>
                          </div>
                        </div>
                      </details>
                    )}
                  </Card>

                  {/* Total Refunds */}
                  {stats.totalRefunded > 0 && (
                    <Card className="p-4 border-red-200 dark:border-red-900">
                      <p className="text-xs text-muted-foreground mb-1">Toplam İade</p>
                      <p className="text-2xl font-bold text-red-600">
                        ₺{stats.totalRefunded.toFixed(2)}
                      </p>
                      {stats.refundBreakdown.length > 0 && (
                        <details className="text-xs mt-2">
                          <summary className="cursor-pointer text-primary hover:underline">
                            Hesaplama Detayı ({stats.refundBreakdown.length} iade)
                          </summary>
                          <div className="mt-2 max-h-48 overflow-y-auto space-y-1 p-2 bg-muted rounded">
                            {stats.refundBreakdown.map((item, idx) => (
                              <div key={idx} className="flex justify-between text-xs border-b border-border pb-1">
                                <span className="text-muted-foreground">
                                  {item.date.toLocaleDateString('tr-TR')}
                                </span>
                                <span className="font-semibold text-red-600">₺{item.amount.toFixed(2)}</span>
                              </div>
                            ))}
                            <div className="flex justify-between font-bold pt-1 border-t-2 border-red-600">
                              <span>Toplam:</span>
                              <span className="text-red-600">₺{stats.totalRefunded.toFixed(2)}</span>
                            </div>
                          </div>
                        </details>
                      )}
                    </Card>
                  )}

                  {/* Net Revenue (if refunds exist) */}
                  {stats.totalRefunded > 0 && (
                    <Card className="p-4 border-blue-200 dark:border-blue-900">
                      <p className="text-xs text-muted-foreground mb-1">Net Ciro</p>
                      <p className="text-2xl font-bold text-blue-600">
                        ₺{(stats.totalRevenue - stats.totalRefunded).toFixed(2)}
                      </p>
                      <details className="text-xs mt-2">
                        <summary className="cursor-pointer text-primary hover:underline">
                          Hesaplama Detayı
                        </summary>
                        <div className="mt-2 p-2 bg-muted rounded space-y-1">
                          <div className="flex justify-between text-xs">
                            <span>Toplam Ciro:</span>
                            <span className="font-semibold">₺{stats.totalRevenue.toFixed(2)}</span>
                          </div>
                          <div className="flex justify-between text-xs text-red-600">
                            <span>İadeler:</span>
                            <span className="font-semibold">-₺{stats.totalRefunded.toFixed(2)}</span>
                          </div>
                          <div className="flex justify-between font-bold pt-1 border-t-2 border-blue-600">
                            <span>Net Ciro:</span>
                            <span className="text-blue-600">₺{(stats.totalRevenue - stats.totalRefunded).toFixed(2)}</span>
                          </div>
                        </div>
                      </details>
                    </Card>
                  )}
                </div>
              </>
            )}

            {/* Tabs */}
            <Tabs defaultValue="purchases" className="w-full">
              <TabsList className="grid w-full grid-cols-4">
                <TabsTrigger value="purchases">
                  Alımlar ({data.purchases.length})
                </TabsTrigger>
                <TabsTrigger value="sales">
                  Satışlar ({data.sales.length})
                </TabsTrigger>
                <TabsTrigger value="logs">
                  Loglar ({data.logs.length})
                </TabsTrigger>
                <TabsTrigger value="refunds">
                  İadeler ({data.refunds.length})
                </TabsTrigger>
              </TabsList>

              {/* Purchases Tab */}
              <TabsContent value="purchases">
                <Card>
                  <CardHeader>
                    <CardTitle>Satın Alma Geçmişi</CardTitle>
                    <CardDescription>
                      Bu ürüne ait tüm stok alım kayıtları
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {data.purchases.length === 0 ? (
                      <div className="text-center p-8">
                        <ShoppingCart className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
                        <p className="text-muted-foreground">Henüz satın alma kaydı yok</p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Tarih</TableHead>
                              <TableHead>Tedarikçi</TableHead>
                              <TableHead className="text-right">Miktar</TableHead>
                              <TableHead className="text-right">Birim Fiyat</TableHead>
                              <TableHead className="text-right">Toplam</TableHead>
                              <TableHead>SKT</TableHead>
                              <TableHead className="text-right">Alım ID</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {data.purchases.map((purchase) =>
                              purchase.items.map((item, idx) => {
                                const supplier = data.suppliers.get(purchase.supplierId);
                                const timestamp = purchase.timestamp instanceof Date
                                  ? purchase.timestamp
                                  : new Date(purchase.timestamp.seconds * 1000);
                                return (
                                  <TableRow key={`${purchase.id}-${idx}`}>
                                    <TableCell>
                                      <div className="text-sm">
                                        {timestamp.toLocaleDateString('tr-TR')}
                                      </div>
                                      <div className="text-xs text-muted-foreground">
                                        {timestamp.toLocaleTimeString('tr-TR')}
                                      </div>
                                    </TableCell>
                                    <TableCell>
                                      {supplier?.name || 'Bilinmiyor'}
                                    </TableCell>
                                    <TableCell className="text-right font-medium">
                                      {item.quantity}
                                    </TableCell>
                                    <TableCell className="text-right">
                                      ₺{item.unitCost.toFixed(2)}
                                    </TableCell>
                                    <TableCell className="text-right font-semibold">
                                      ₺{(item.quantity * item.unitCost).toFixed(2)}
                                    </TableCell>
                                    <TableCell>
                                      {item.expiryDate ? (
                                        <Badge variant="outline" className="text-xs">
                                          {item.expiryDate instanceof Date
                                            ? item.expiryDate.toLocaleDateString('tr-TR')
                                            : new Date(item.expiryDate.seconds * 1000).toLocaleDateString('tr-TR')}
                                        </Badge>
                                      ) : (
                                        '-'
                                      )}
                                    </TableCell>
                                    <TableCell className="text-right">
                                      <code className="text-xs bg-muted px-2 py-1 rounded">
                                        {purchase.id}
                                      </code>
                                    </TableCell>
                                  </TableRow>
                                );
                              })
                            )}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Sales Tab */}
              <TabsContent value="sales">
                <Card>
                  <CardHeader>
                    <CardTitle>Satış Geçmişi</CardTitle>
                    <CardDescription>
                      Bu ürüne ait tüm satış kayıtları
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {data.sales.length === 0 ? (
                      <div className="text-center p-8">
                        <TrendingUp className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
                        <p className="text-muted-foreground">Henüz satış kaydı yok</p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Tarih</TableHead>
                              <TableHead>Ödeme</TableHead>
                              <TableHead className="text-right">Miktar</TableHead>
                              <TableHead className="text-right">Birim Fiyat</TableHead>
                              <TableHead className="text-right">Toplam</TableHead>
                              <TableHead className="text-right">Maliyet</TableHead>
                              <TableHead className="text-right">Kar</TableHead>
                              <TableHead>Durum</TableHead>
                              <TableHead className="text-right">Satış ID</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {data.sales.map((sale) =>
                              sale.items.map((item, idx) => {
                                const timestamp = sale.timestamp instanceof Date
                                  ? sale.timestamp
                                  : new Date(sale.timestamp.seconds * 1000);
                                const profit = item.subtotal - (item.quantity * item.unitCost);
                                return (
                                  <TableRow key={`${sale.id}-${idx}`}>
                                    <TableCell>
                                      <div className="text-sm">
                                        {timestamp.toLocaleDateString('tr-TR')}
                                      </div>
                                      <div className="text-xs text-muted-foreground">
                                        {timestamp.toLocaleTimeString('tr-TR')}
                                      </div>
                                    </TableCell>
                                    <TableCell>
                                      <Badge variant="outline">
                                        {sale.paymentType === 'cash' ? 'Nakit' :
                                          sale.paymentType === 'card' ? 'Kart' : 'Veresiye'}
                                      </Badge>
                                    </TableCell>
                                    <TableCell className="text-right font-medium">
                                      {item.quantity}
                                    </TableCell>
                                    <TableCell className="text-right">
                                      ₺{item.unitPrice.toFixed(2)}
                                    </TableCell>
                                    <TableCell className="text-right font-semibold">
                                      ₺{item.subtotal.toFixed(2)}
                                    </TableCell>
                                    <TableCell className="text-right text-muted-foreground">
                                      ₺{(item.quantity * item.unitCost).toFixed(2)}
                                    </TableCell>
                                    <TableCell className="text-right">
                                      <span className={profit >= 0 ? 'text-green-600 font-semibold' : 'text-red-600 font-semibold'}>
                                        ₺{profit.toFixed(2)}
                                      </span>
                                    </TableCell>
                                    <TableCell>
                                      <Badge variant={sale.status === 'completed' ? 'default' : 'destructive'}>
                                        {sale.status === 'completed' ? 'Tamamlandı' : 'İade'}
                                      </Badge>
                                    </TableCell>
                                    <TableCell className="text-right">
                                      <code className="text-xs bg-muted px-2 py-1 rounded">
                                        {sale.id}
                                      </code>
                                    </TableCell>
                                  </TableRow>
                                );
                              })
                            )}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Logs Tab */}
              <TabsContent value="logs">
                <Card>
                  <CardHeader>
                    <CardTitle>Sistem Logları</CardTitle>
                    <CardDescription>
                      Bu ürüne ait tüm sistem kayıtları ve değişiklikler
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {data.logs.length === 0 ? (
                      <div className="text-center p-8">
                        <FileText className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
                        <p className="text-muted-foreground">Henüz log kaydı yok</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {data.logs.map((log) => {
                          const timestamp = log.timestamp instanceof Date
                            ? log.timestamp
                            : new Date(log.timestamp.seconds * 1000);
                          return (
                            <div
                              key={log.id}
                              className="p-4 bg-muted rounded-lg border border-border"
                            >
                              <div className="flex items-start justify-between mb-2">
                                <Badge variant="outline">
                                  {log.type === 'stock_adjustment' ? 'Stok Düzeltme' :
                                    log.type === 'cash_difference' ? 'Kasa Farkı' :
                                      log.type === 'split_product' ? 'Ürün Bölme' : log.type}
                                </Badge>
                                <span className="text-xs text-muted-foreground">
                                  {timestamp.toLocaleString('tr-TR')}
                                </span>
                              </div>
                              <p className="text-sm mb-2">{log.description}</p>
                              {Object.keys(log.metadata).length > 0 && (
                                <details className="text-xs">
                                  <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
                                    Detaylar
                                  </summary>
                                  <pre className="mt-2 p-2 bg-background rounded border border-border overflow-x-auto">
                                    {JSON.stringify(log.metadata, null, 2)}
                                  </pre>
                                </details>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Refunds Tab */}
              <TabsContent value="refunds">
                <Card>
                  <CardHeader>
                    <CardTitle>İade Geçmişi</CardTitle>
                    <CardDescription>
                      Bu ürüne ait tüm iade kayıtları
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {data.refunds.length === 0 ? (
                      <div className="text-center p-8">
                        <RefreshCw className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
                        <p className="text-muted-foreground">Henüz iade kaydı yok</p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Tarih</TableHead>
                              <TableHead>İade Yöntemi</TableHead>
                              <TableHead className="text-right">Miktar</TableHead>
                              <TableHead className="text-right">İade Tutarı</TableHead>
                              <TableHead>Orijinal Satış ID</TableHead>
                              <TableHead className="text-right">İade ID</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {data.refunds.map((refund) =>
                              refund.items
                                .filter(item => item.productId === data.product?.id)
                                .map((item, idx) => {
                                  const timestamp = getRefundDate(refund);
                                  return (
                                    <TableRow key={`${refund.id}-${idx}`}>
                                      <TableCell>
                                        <div className="text-sm">
                                          {timestamp.toLocaleDateString('tr-TR')}
                                        </div>
                                        <div className="text-xs text-muted-foreground">
                                          {timestamp.toLocaleTimeString('tr-TR')}
                                        </div>
                                      </TableCell>
                                      <TableCell>
                                        <Badge variant="outline">
                                          {getRefundPaymentLabel(refund)}
                                        </Badge>
                                      </TableCell>
                                      <TableCell className="text-right font-medium">
                                        {item.quantity}
                                      </TableCell>
                                      <TableCell className="text-right font-semibold text-destructive">
                                        ₺{getRefundItemAmount(item).toFixed(2)}
                                      </TableCell>
                                      <TableCell>
                                        <code className="text-xs bg-muted px-2 py-1 rounded">
                                          {getRefundSaleId(refund)}
                                        </code>
                                      </TableCell>
                                      <TableCell className="text-right">
                                        <code className="text-xs bg-muted px-2 py-1 rounded">
                                          {refund.id}
                                        </code>
                                      </TableCell>
                                    </TableRow>
                                  );
                                })
                            )}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </div>
        )}
      </div>
    </div>
  );
}
