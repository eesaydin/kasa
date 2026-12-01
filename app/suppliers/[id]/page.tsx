'use client';

import { useEffect, useState, useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, FileText, Edit, Sparkles, Wrench } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { getSupplierById } from '@/lib/firebase/suppliers';
import { useSupplierPurchases } from '@/hooks/use-purchases';
import { useSupplierPayments } from '@/hooks/use-suppliers';
import { useProductsContext } from '@/contexts/products-context';
import { Supplier } from '@/types';
import { generateSupplierDetailPDF, SupplierPDFExportType } from '@/lib/utils/supplier-detail-pdf';
import { SupplierPDFExportModal } from '@/components/supplier-pdf-export-modal';
import SupplierHeader from '@/components/suppliers/detail/SupplierHeader';
import SupplierStatsCards from '@/components/suppliers/detail/SupplierStatsCards';
import ProductsTab from '@/components/suppliers/detail/ProductsTab';
import PurchasesTab from '@/components/suppliers/detail/PurchasesTab';
import PaymentsTab from '@/components/suppliers/detail/PaymentsTab';
import { Skeleton } from '@/components/ui/skeleton';
import { useSupplierCatalog } from '@/hooks/use-reorder-assistant';
import { useAuth } from '@/contexts/auth-context';
import { calculateSupplierStatsFromSummary } from '@/lib/utils/supplier-stats';

export default function SupplierDetailPage() {
  const params = useParams();
  const router = useRouter();
  const supplierId = params.id as string;

  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [loading, setLoading] = useState(true);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('products');
  const [loadedTabs, setLoadedTabs] = useState({ purchases: false, payments: false });
  const { userProfile } = useAuth();

  const { purchases, loading: purchasesLoading, refresh: refreshPurchases } = useSupplierPurchases(loadedTabs.purchases ? supplierId : null);
  const { payments, loading: paymentsLoading, refresh: refreshPayments } = useSupplierPayments(loadedTabs.payments ? supplierId : null);
  const { catalog, loading: catalogLoading, error: catalogError } = useSupplierCatalog(supplierId, userProfile?.role === 'admin');
  const { products, loading: productsLoading } = useProductsContext();

  // Callback for when a payment is updated
  const handlePaymentUpdated = async () => {
    // Refresh payments list
    refreshPayments();
    // Also refresh supplier data to get updated balance
    try {
      const data = await getSupplierById(supplierId);
      if (data) {
        setSupplier(data);
      }
    } catch (error) {
      console.error('Error refreshing supplier:', error);
    }
  };

  // Callback for when a purchase is updated or supplier changed
  const handlePurchaseUpdated = async () => {
    refreshPurchases();
    try {
      const data = await getSupplierById(supplierId);
      if (data) {
        setSupplier(data);
      }
    } catch (error) {
      console.error('Error refreshing supplier:', error);
    }
  };

  // Fetch supplier data
  useEffect(() => {
    const fetchSupplier = async () => {
      try {
        const data = await getSupplierById(supplierId);
        if (data) {
          setSupplier(data);
        } else {
          // Supplier not found, redirect back
          router.push('/suppliers');
        }
      } catch (error) {
        console.error('Error fetching supplier:', error);
        router.push('/suppliers');
      } finally {
        setLoading(false);
      }
    };

    fetchSupplier();
  }, [supplierId, router]);

  // Calculate stats
  const stats = supplier
    ? calculateSupplierStatsFromSummary(supplier.reorderSummary, supplier.totalBalance)
    : null;

  // Get products from this supplier - from purchases
  const supplierProducts = useMemo(() => {
    const productIds = new Set(Object.keys(catalog?.products || {}));
    return products.filter(product => productIds.has(product.id) && !product.isArchived);
  }, [catalog, products]);

  // Handle PDF export
  const handlePDFExport = async (exportType: SupplierPDFExportType) => {
    if (!supplier || !stats) return;
    try {
      await generateSupplierDetailPDF(
        supplier,
        stats,
        purchases,
        payments,
        supplierProducts,
        exportType
      );
    } catch (error) {
      console.error('Error exporting to PDF:', error);
      alert('PDF oluşturulurken bir hata oluştu');
    }
  };

  if (loading || !supplier) {
    return (
      <div className="container mx-auto p-6 space-y-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-32" />
          ))}
        </div>
        <Skeleton className="h-96" />
      </div>
    );
  }

  return (
    <div className="container mx-auto p-4 sm:p-6 space-y-4 sm:space-y-6">
      {/* Header with back button */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
        <div className="flex items-center gap-3 sm:gap-4">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => router.push('/suppliers')}
            className="h-8 w-8 sm:h-9 sm:w-9"
          >
            <ArrowLeft className="h-4 w-4 sm:h-5 sm:w-5" />
          </Button>
          <div>
            <h1 className="text-xl sm:text-3xl font-bold truncate max-w-[200px] sm:max-w-none">{supplier.name}</h1>
            <p className="text-xs sm:text-sm text-muted-foreground">Tedarikçi Detayları</p>
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex gap-1.5 sm:gap-2 ml-11 sm:ml-0">
          {userProfile?.role === 'admin' && (
            <Button
              size="sm"
              onClick={() => router.push(`/suppliers/${supplierId}/order-assistant`)}
              className="h-8 sm:h-9 px-2 sm:px-3"
            >
              <Sparkles className="h-3.5 w-3.5 sm:h-4 sm:w-4 sm:mr-2" />
              <span className="hidden sm:inline">Akıllı Sipariş</span>
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setEditModalOpen(true)}
            className="h-8 sm:h-9 px-2 sm:px-3"
          >
            <Edit className="h-3.5 w-3.5 sm:h-4 sm:w-4 sm:mr-2" />
            <span className="hidden sm:inline">Düzenle</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPdfModalOpen(true)}
            className="h-8 sm:h-9 px-2 sm:px-3"
          >
            <FileText className="h-3.5 w-3.5 sm:h-4 sm:w-4 sm:mr-2" />
            <span className="hidden sm:inline">PDF</span>
          </Button>
        </div>
      </div>

      {/* Supplier info and contact */}
      <SupplierHeader supplier={supplier} />

      {/* Stats cards */}
      {stats && <SupplierStatsCards stats={stats} />}

      {!supplier.reorderSummary || (!catalogLoading && !catalog) ? (
        <Card className="border-amber-300 bg-amber-50/70 p-4 text-sm text-amber-900">
          <div className="flex items-start gap-3">
            <Wrench className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-medium">{catalogError === 'permission-denied' ? 'Katalog hazır, ancak Firestore okuma izni yok' : 'Sipariş istatistikleri henüz hazır değil'}</p>
              <p className="mt-1 text-xs text-amber-800">{catalogError === 'permission-denied' ? 'Güncel firestore.rules dosyasını Firebase projesine deploy edin.' : 'Ürün kataloğu ve özet kartları için bakım işlemini çalıştırın.'}</p>
              {catalogError !== 'permission-denied' && <Button variant="link" className="h-auto p-0 pt-1 text-amber-900" onClick={() => router.push('/admin/maintenance')}>
                Bakım ekranına git
              </Button>}
            </div>
          </div>
        </Card>
      ) : null}

      {/* Tabs with content */}
      <Tabs value={activeTab} onValueChange={(value) => {
        setActiveTab(value);
        if (value === 'purchases') setLoadedTabs((old) => ({ ...old, purchases: true }));
        if (value === 'payments') setLoadedTabs((old) => ({ ...old, payments: true }));
      }} className="w-full">
        <TabsList className="grid w-full grid-cols-3 h-9 sm:h-10">
          <TabsTrigger value="products" className="text-xs sm:text-sm px-1 sm:px-3">
            Ürünler <span className="hidden sm:inline">({supplierProducts.length})</span>
          </TabsTrigger>
          <TabsTrigger value="purchases" className="text-xs sm:text-sm px-1 sm:px-3">
            Alımlar <span className="hidden sm:inline">({purchases.length})</span>
          </TabsTrigger>
          <TabsTrigger value="payments" className="text-xs sm:text-sm px-1 sm:px-3">
            Ödemeler <span className="hidden sm:inline">({payments.length})</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="products" className="mt-6">
          <ProductsTab
            products={supplierProducts}
            loading={productsLoading || catalogLoading}
          />
        </TabsContent>

        <TabsContent value="purchases" className="mt-6">
          <PurchasesTab
            purchases={purchases}
            loading={purchasesLoading}
            onPurchaseUpdated={handlePurchaseUpdated}
          />
        </TabsContent>

        <TabsContent value="payments" className="mt-6">
          <PaymentsTab
            payments={payments}
            supplierId={supplierId}
            loading={paymentsLoading}
            onPaymentUpdated={handlePaymentUpdated}
          />
        </TabsContent>
      </Tabs>

      {/* PDF Export Modal */}
      <SupplierPDFExportModal
        open={pdfModalOpen}
        onOpenChange={setPdfModalOpen}
        onExport={handlePDFExport}
        supplierName={supplier.name}
      />

    </div>
  );
}
