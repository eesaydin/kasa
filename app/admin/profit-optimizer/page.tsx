'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
    getAll
} from '@/lib/firebase/db';
import { useAuth } from '@/contexts/auth-context';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import {
  TrendingUp,
  AlertTriangle,
  Loader2,
  DollarSign,
  LineChart,
  Calculator,
  Save,
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Product, Sale } from '@/types'; // Import Product and Sale types
import {
    calculateProductMetrics,
    optimizePrices,
    OptimizationResult,
    RiskLevel,
    ProductMetrics
} from '@/lib/utils/profit-algorithm';

export default function ProfitOptimizerPage() {
    const router = useRouter();
    const { userProfile } = useAuth();
    const { toast } = useToast();

    const [loading, setLoading] = useState(true);
    const [products, setProducts] = useState<Product[]>([]);
    const [sales, setSales] = useState<Sale[]>([]);
    const [metricsMap, setMetricsMap] = useState<Map<string, ProductMetrics>>(new Map());

    // Simulation State
    const [targetProfit, setTargetProfit] = useState<string>('50000');
    const [riskLevel, setRiskLevel] = useState<RiskLevel>('low');
    const [results, setResults] = useState<OptimizationResult[]>([]);
    const [currentMonthlyProfit, setCurrentMonthlyProfit] = useState(0);

    // Load Data
    useEffect(() => {
        const fetchData = async () => {
            try {
                setLoading(true);
                // Fetch Products
                const productsData = await getAll<Product>('products');

                // Sales are filtered to the last 30 days on the client to avoid an extra index
                const salesData = await getAll<Sale>('sales');

                const thirtyDaysAgo = new Date();
                thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

                const recentSales = salesData.filter(s => {
                    const date = s.timestamp instanceof Date
                        ? s.timestamp
                        : new Date((s.timestamp as any).seconds * 1000);
                    return date >= thirtyDaysAgo && s.status === 'completed';
                });

                // Calculate Metrics
                const metrics = calculateProductMetrics(productsData, recentSales);

                // Calculate current total profit (last 30 days)
                let totalCurrentProfit = 0;
                metrics.forEach(m => {
                    totalCurrentProfit += (m.revenueContribution - m.cogs);
                });

                setProducts(productsData);
                setSales(recentSales);
                setMetricsMap(metrics);
                setCurrentMonthlyProfit(totalCurrentProfit);
                setLoading(false);

            } catch (error) {
                console.error('Data fetch error:', error);
                toast({
                    title: 'Hata',
                    description: 'Veriler yüklenirken bir hata oluştu.',
                    variant: 'destructive'
                });
                setLoading(false);
            }
        };

        fetchData();
    }, [toast]);

    // State for manual overrides
    const [manualOverrides, setManualOverrides] = useState<Map<string, number>>(new Map());

    const handlePriceChange = (productId: string, newPrice: string) => {
        const price = parseFloat(newPrice);
        if (isNaN(price)) return;

        setManualOverrides(prev => {
            const next = new Map(prev);
            next.set(productId, price);
            return next;
        });
    };

    // Calculate applied results (algorithm results + overrides)
    const appliedResults = results.map(res => {
        if (manualOverrides.has(res.productId)) {
            const overriddenPrice = manualOverrides.get(res.productId)!;
            const priceChangePercent = ((overriddenPrice - res.currentPrice) / res.currentPrice) * 100;
            const estimatedExtraProfit = (overriddenPrice - res.currentPrice) * res.metrics.salesVelocity;

            return {
                ...res,
                suggestedPrice: overriddenPrice,
                priceChangePercent,
                estimatedExtraProfit,
                reasoning: res.reasoning + " (Manuel Düzenlendi)"
            };
        }
        return res;
    });

    const totalEstimatedExtraProfit = appliedResults.reduce((sum, res) => sum + res.estimatedExtraProfit, 0);

    const handleSimulate = () => {
        const target = parseFloat(targetProfit);
        if (isNaN(target) || target <= 0) {
            toast({
                title: 'Geçersiz Hedef',
                description: 'Lütfen geçerli bir hedef kâr tutarı giriniz.',
                variant: 'destructive'
            });
            return;
        }

        const optimizationResults = optimizePrices(
            products,
            metricsMap,
            target,
            currentMonthlyProfit, // Use calculated current profit
            riskLevel
        );

        setResults(optimizationResults);
        setManualOverrides(new Map()); // Reset overrides on new simulation logic

        if (optimizationResults.length === 0) {
            toast({
                title: 'Simülasyon Tamamlandı',
                description: 'Hedef kâra ulaşmak için önerilen bir değişiklik bulunamadı veya hedef zaten düşük.',
            });
        } else {
            toast({
                title: "Analiz Tamamlandı",
                description: `${optimizationResults.length} adet fiyat önerisi oluşturuldu.`
            })
        }
    };

    const handleApplyPrices = () => {
        // Here we would create a batch update in Firestore using 'appliedResults'

        toast({
            title: 'Simülasyon Modu',
            description: `Toplam ${appliedResults.length} ürün için fiyat değişikliği simüle edildi. (Veritabanı güncellenmedi)`,
            variant: 'default'
        });
    };

    if (loading) {
        return (
            <div className="min-h-screen bg-background flex items-center justify-center">
                <div className="text-center">
                    <Loader2 className="w-10 h-10 animate-spin text-primary mx-auto mb-4" />
                    <p className="text-muted-foreground">Veriler Analiz Ediliyor...</p>
                </div>
            </div>
        );
    }

    // Check Permissions (Client-side only)
    if (userProfile?.role !== 'admin') {
        return (
            <div className="p-8 text-center text-red-500">
                <AlertTriangle className="mx-auto h-12 w-12 mb-4" />
                Bu sayfaya erişim yetkiniz yok.
                <div className="mt-4">
                    <Button onClick={() => router.push('/')} variant="outline">Ana Sayfaya Dön</Button>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-background p-6">
            <div className="max-w-7xl mx-auto space-y-6">

                {/* Header */}
                <div className="py-6 space-y-2">
                    <h1 className="text-3xl font-bold tracking-tight">Kâr Optimizasyon Motoru</h1>
                    <p className="text-muted-foreground text-lg">
                        Yapay zeka destekli fiyatlandırma stratejileri ile kârlılığı maksimize edin.
                    </p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {/* Controls */}
                    <Card className="lg:col-span-1 h-fit">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                <Calculator className="w-5 h-5 text-primary" />
                                Simülasyon Ayarları
                            </CardTitle>
                            <CardDescription>Hedeflerinizi belirleyin</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-6">
                            <div className="space-y-2">
                                <Label>Hedef Aylık Net Kâr (₺)</Label>
                                <div className="relative">
                                    <DollarSign className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                    <Input
                                        type="number"
                                        value={targetProfit}
                                        onChange={(e) => setTargetProfit(e.target.value)}
                                        className="pl-9"
                                    />
                                </div>
                                <p className="text-xs text-muted-foreground">
                                    Mevcut son 30 gün kârı: <span className="font-semibold text-green-600">₺{currentMonthlyProfit.toFixed(2)}</span>
                                </p>
                            </div>

                            <div className="space-y-4">
                                <Label>Risk İştahı</Label>
                                <Tabs value={riskLevel} onValueChange={(v) => setRiskLevel(v as RiskLevel)} className="w-full">
                                    <TabsList className="grid w-full grid-cols-3">
                                        <TabsTrigger value="low">Düşük</TabsTrigger>
                                        <TabsTrigger value="medium">Orta</TabsTrigger>
                                        <TabsTrigger value="high">Yüksek</TabsTrigger>
                                    </TabsList>
                                </Tabs>
                                <div className="text-xs text-muted-foreground p-3 bg-muted rounded-md bg-opacity-50">
                                    {riskLevel === 'low' && "Sadece 'Nakit İneği' ürünlerine minik zamlar (%3). Müşteri kaybı riski minimal."}
                                    {riskLevel === 'medium' && "Dengeli yaklaşım. İneklere %5 zam, Soru İşaretlerine %5 indirim."}
                                    {riskLevel === 'high' && "Agresif büyüme. İneklere %10 zam, Yıldızlara %2 zam. Müşteri tepkisi riski var."}
                                </div>
                            </div>

                            <Button onClick={handleSimulate} className="w-full" size="lg">
                                <LineChart className="w-4 h-4 mr-2" />
                                Analiz Et & Hesapla
                            </Button>
                        </CardContent>
                    </Card>

                    {/* Stats & Summary */}
                    <div className="lg:col-span-2 space-y-6">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <Card>
                                <CardHeader className="pb-2">
                                    <CardTitle className="text-sm font-medium">Tahmini Ek Kâr</CardTitle>
                                </CardHeader>
                                <CardContent>
                                    <div className="text-2xl font-bold text-green-600">
                                        +₺{totalEstimatedExtraProfit.toFixed(2)}
                                    </div>
                                    <p className="text-xs text-muted-foreground mt-1">
                                        Aylık projeksiyon
                                    </p>
                                </CardContent>
                            </Card>
                            <Card>
                                <CardHeader className="pb-2">
                                    <CardTitle className="text-sm font-medium">Önerilen Değişiklikler</CardTitle>
                                </CardHeader>
                                <CardContent>
                                    <div className="text-2xl font-bold">
                                        {results.length}
                                    </div>
                                    <p className="text-xs text-muted-foreground mt-1">
                                        Ürün etkilendi
                                    </p>
                                </CardContent>
                            </Card>
                            <Card>
                                <CardHeader className="pb-2">
                                    <CardTitle className="text-sm font-medium">Yeni Toplam Kâr Hedefi</CardTitle>
                                </CardHeader>
                                <CardContent>
                                    <div className="text-2xl font-bold text-primary">
                                        ₺{(currentMonthlyProfit + totalEstimatedExtraProfit).toFixed(2)}
                                    </div>
                                    <p className="text-xs text-muted-foreground mt-1">
                                        Mevcut + Ek Kâr
                                    </p>
                                </CardContent>
                            </Card>
                        </div>

                        {/* Results Table */}
                        <Card className="h-full">
                            <CardHeader>
                                <div className="flex items-center justify-between">
                                    <div>
                                        <CardTitle>Fiyat Önerileri</CardTitle>
                                        <CardDescription>Algoritmanın hesapladığı optimal fiyatlar</CardDescription>
                                    </div>
                                    {results.length > 0 && (
                                        <Button onClick={handleApplyPrices} variant="default">
                                            <Save className="w-4 h-4 mr-2" />
                                            Seçili Fiyatları Uygula
                                        </Button>
                                    )}
                                </div>
                            </CardHeader>
                            <CardContent>
                                {results.length === 0 ? (
                                    <div className="text-center py-12 text-muted-foreground">
                                        <TrendingUp className="w-12 h-12 mx-auto mb-4 opacity-20" />
                                        <p>Henüz bir simülasyon yapılmadı veya öneri bulunamadı.</p>
                                        <p className="text-sm mt-2">Sol taraftan ayarları yapıp "Analiz Et" butonuna basın.</p>
                                    </div>
                                ) : (
                                    <div className="rounded-md border">
                                        <Table>
                                            <TableHeader>
                                                <TableRow>
                                                    <TableHead>Ürün</TableHead>
                                                    <TableHead>Sınıf</TableHead>
                                                    <TableHead className="text-right">Mevcut</TableHead>
                                                    <TableHead className="text-right text-primary font-bold">Önerilen</TableHead>
                                                    <TableHead className="text-right">Değişim</TableHead>
                                                    <TableHead className="text-right">Ek Kâr (Ay)</TableHead>
                                                    <TableHead>Neden?</TableHead>
                                                </TableRow>
                                            </TableHeader>
                                            <TableBody>
                                                {appliedResults.map((res) => {
                                                    const product = products.find(p => p.id === res.productId);
                                                    return (
                                                        <TableRow key={res.productId}>
                                                            <TableCell className="font-medium">
                                                                {product?.name || 'Bilinmeyen Ürün'}
                                                                <div className="text-xs text-muted-foreground block md:hidden">
                                                                    Stok: {product?.stock}
                                                                </div>
                                                            </TableCell>
                                                            <TableCell>
                                                                <Badge variant="outline" className={`
                                                        ${res.metrics.classification === 'star' ? 'bg-yellow-100 text-yellow-800 border-yellow-200' : ''}
                                                        ${res.metrics.classification === 'cash_cow' ? 'bg-green-100 text-green-800 border-green-200' : ''}
                                                        ${res.metrics.classification === 'question_mark' ? 'bg-blue-100 text-blue-800 border-blue-200' : ''}
                                                        ${res.metrics.classification === 'dog' ? 'bg-gray-100 text-gray-800 border-gray-200' : ''}
                                                    `}>
                                                                    {res.metrics.classification === 'star' && 'Yıldız'}
                                                                    {res.metrics.classification === 'cash_cow' && 'İnek'}
                                                                    {res.metrics.classification === 'question_mark' && '? işareti'}
                                                                    {res.metrics.classification === 'dog' && 'Yük'}
                                                                </Badge>
                                                            </TableCell>
                                                            <TableCell className="text-right font-mono">₺{res.currentPrice.toFixed(2)}</TableCell>
                                                            <TableCell className="text-right">
                                                                <Input
                                                                    type="number"
                                                                    defaultValue={res.suggestedPrice.toFixed(2)}
                                                                    onChange={(e) => handlePriceChange(res.productId, e.target.value)}
                                                                    className="w-24 text-right ml-auto h-8 font-mono font-bold text-primary"
                                                                    step="0.01"
                                                                />
                                                            </TableCell>
                                                            <TableCell className={`text-right font-bold ${res.priceChangePercent > 0 ? 'text-green-600' : 'text-red-600'}`}>
                                                                {res.priceChangePercent > 0 ? '+' : ''}{res.priceChangePercent.toFixed(1)}%
                                                            </TableCell>
                                                            <TableCell className="text-right text-green-600 font-medium">
                                                                +₺{res.estimatedExtraProfit.toFixed(2)}
                                                            </TableCell>
                                                            <TableCell className="text-xs text-muted-foreground w-1/4">
                                                                {res.reasoning}
                                                            </TableCell>
                                                        </TableRow>
                                                    );
                                                })}
                                            </TableBody>
                                        </Table>
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    </div>
                </div>
            </div>
        </div>
    );
}
