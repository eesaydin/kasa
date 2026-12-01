'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Camera } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useProductsContext } from '@/contexts/products-context';
import { useProductSearchRanking } from '@/contexts/product-search-ranking-context';
import { usePurchases } from '@/hooks/use-purchases';
import { useAuth } from '@/contexts/auth-context';
import { useToast } from '@/hooks/use-toast';
import { calculateStockStats } from '@/lib/utils/stock-calculations';
import StockStatsCards from '@/components/stock/StockStatsCards';
import StockTable from '@/components/stock/StockTable';
import { AddPurchaseModal } from '@/components/add-purchase-modal';
import { BarcodeScannerModal } from '@/components/barcode-scanner-modal';
import { useAppHeader } from '@/contexts/app-header-context';
import { findBarcodeMatches } from '@/lib/search';

export default function StockManagementPage() {
  const router = useRouter();
  const { userProfile } = useAuth();
  const { products, loading: productsLoading } = useProductsContext();
  const { salesRankByProductId } = useProductSearchRanking();
  const { purchases, loading: purchasesLoading } = usePurchases();
  const { toast } = useToast();
  const { setHeaderButtons } = useAppHeader();

  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [preSelectedProductId, setPreSelectedProductId] = useState<string | undefined>(undefined);
  const [showBarcodeScanner, setShowBarcodeScanner] = useState(false);

  const isAdmin = userProfile?.role === 'admin';

  // Handler functions
  const handleGeneralPurchase = () => {
    setPreSelectedProductId(undefined);
    setShowPurchaseModal(true);
  };

  const handleAddStock = (productId: string) => {
    setPreSelectedProductId(productId);
    setShowPurchaseModal(true);
  };

  const handleBarcodeScanned = (barcode: string) => {
    const product = findBarcodeMatches(products, barcode, { mode: "stock", salesRankByProductId })[0];

    if (product) {
      setShowBarcodeScanner(false);
      toast({
        title: 'Ürün Bulundu',
        description: `${product.name} - Stok ekleme modalı açılıyor`,
      });
      handleAddStock(product.id);
    } else {
      toast({
        title: 'Ürün Bulunamadı',
        description: `Barkod: ${barcode} - Sistemde kayıtlı değil`,
        variant: 'destructive',
      });
    }
  };

  // Register header buttons
  useEffect(() => {
    setHeaderButtons([
      <Button
        key="barcode-scanner"
        onClick={() => setShowBarcodeScanner(true)}
        variant="outline"
        className="border-border"
      >
        <Camera className="w-4 h-4 md:mr-2" />
        <span className="hidden md:inline">Barkod Okut</span>
      </Button>,
      <Button
        key="add-purchase"
        onClick={handleGeneralPurchase}
        className="bg-primary hover:bg-primary/90"
      >
        <Plus className="w-4 h-4 md:mr-2" />
        <span className="hidden md:inline">Yeni Stok Satın Al</span>
      </Button>
    ])

    return () => setHeaderButtons([])
  }, [setHeaderButtons])

  // Admin değilse erişim engelle
  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <Card className="p-8 text-center">
          <p className="text-lg font-semibold text-foreground mb-2">Erişim Engellendi</p>
          <p className="text-muted-foreground mb-4">
            Stok yönetimi sadece admin kullanıcıları için erişilebilir
          </p>
          <Button onClick={() => router.push('/')}>Ana Sayfaya Dön</Button>
        </Card>
      </div>
    );
  }

  // İstatistikleri hesapla
  const stats = calculateStockStats(products, purchases);
  const loading = productsLoading || purchasesLoading;

  return (
    <div className="min-h-screen bg-background p-4 sm:p-6 lg:p-8">
      <div className="w-full">
        {/* İstatistik Kartları */}
        <div className="mb-4 sm:mb-6">
          <StockStatsCards stats={stats} />
        </div>

        {/* Stok Tablosu */}
        <StockTable
          products={products}
          loading={loading}
          onAddStock={handleAddStock}
        />

        {/* Bilgilendirme Kartı */}
        <Card className="mt-4 sm:mt-6 p-3 sm:p-4 bg-blue-50 dark:bg-blue-950 border-blue-200 dark:border-blue-800">
          <div className="flex items-start gap-2 sm:gap-3">
            <div className="text-blue-600 dark:text-blue-400">ℹ️</div>
            <div>
              <p className="text-xs sm:text-sm font-medium text-blue-900 dark:text-blue-100 mb-1">
                Stok Nasıl Eklenir?
              </p>
              <p className="text-xs sm:text-sm text-blue-800 dark:text-blue-200">
                Stok eklemek için yukarıdaki <strong>Yeni Stok Satın Al</strong> butonuna veya
                her ürünün yanındaki <strong>Stok Ekle</strong> butonuna tıklayın.
              </p>
            </div>
          </div>
        </Card>

        {/* Purchase Modal */}
        <AddPurchaseModal
          open={showPurchaseModal}
          onOpenChange={setShowPurchaseModal}
          preSelectedProductId={preSelectedProductId}
        />

        {/* Barcode Scanner Modal */}
        <BarcodeScannerModal
          open={showBarcodeScanner}
          onOpenChange={setShowBarcodeScanner}
          onScan={handleBarcodeScanned}
        />
      </div>
    </div>
  );
}
