'use client';

import { useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { Purchase } from '@/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ShoppingCart, AlertTriangle, Pencil } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { isExpiryDateWarning, isExpired } from '@/lib/utils/supplier-stats';
import { EditPurchaseModal } from '@/components/edit-purchase-modal';
import { formatCurrency } from '@/lib/utils/number-format';

interface PurchasesTabProps {
  purchases: Purchase[];
  loading: boolean;
  onPurchaseUpdated?: () => void;
}

type SortOrder = 'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc';

export default function PurchasesTab({ purchases, loading, onPurchaseUpdated }: PurchasesTabProps) {
  const router = useRouter();
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [productFilter, setProductFilter] = useState('all');
  const [sortOrder, setSortOrder] = useState<SortOrder>('date-desc');
  const [editingPurchase, setEditingPurchase] = useState<Purchase | null>(null);
  const [editingItemIndex, setEditingItemIndex] = useState<number | undefined>(undefined);
  const [showEditModal, setShowEditModal] = useState(false);

  // Get unique products from all purchases for filter dropdown
  const availableProducts = useMemo(() => {
    const productMap = new Map<string, string>();
    purchases.forEach((purchase) => {
      purchase.items.forEach((item) => {
        if (!productMap.has(item.productId)) {
          productMap.set(item.productId, item.productName);
        }
      });
    });
    return Array.from(productMap.entries()).map(([id, name]) => ({ id, name }));
  }, [purchases]);

  // Filter and sort purchases
  const filteredAndSortedPurchases = useMemo(() => {
    let filtered = [...purchases];

    // Date range filter
    if (startDate) {
      const start = new Date(startDate).getTime();
      filtered = filtered.filter((p) => {
        const timestamp = p.timestamp instanceof Date ? p.timestamp.getTime() : (p.timestamp as any).toMillis();
        return timestamp >= start;
      });
    }
    if (endDate) {
      const end = new Date(endDate).getTime() + 86400000; // Add 1 day to include end date
      filtered = filtered.filter((p) => {
        const timestamp = p.timestamp instanceof Date ? p.timestamp.getTime() : (p.timestamp as any).toMillis();
        return timestamp < end;
      });
    }

    // Product filter
    if (productFilter !== 'all') {
      filtered = filtered.filter((p) =>
        p.items.some((item) => item.productId === productFilter)
      );
    }

    // Sorting
    filtered.sort((a, b) => {
      switch (sortOrder) {
        case 'date-desc': {
          const aTime = a.timestamp instanceof Date ? a.timestamp.getTime() : (a.timestamp as any).toMillis();
          const bTime = b.timestamp instanceof Date ? b.timestamp.getTime() : (b.timestamp as any).toMillis();
          return bTime - aTime;
        }
        case 'date-asc': {
          const aTime = a.timestamp instanceof Date ? a.timestamp.getTime() : (a.timestamp as any).toMillis();
          const bTime = b.timestamp instanceof Date ? b.timestamp.getTime() : (b.timestamp as any).toMillis();
          return aTime - bTime;
        }
        case 'amount-desc':
          return b.totalAmount - a.totalAmount;
        case 'amount-asc':
          return a.totalAmount - b.totalAmount;
        default:
          return 0;
      }
    });

    return filtered;
  }, [purchases, startDate, endDate, productFilter, sortOrder]);

  // Group purchases by date
  const groupedPurchasesByDate = useMemo(() => {
    const groups = new Map<string, typeof filteredAndSortedPurchases>();

    filteredAndSortedPurchases.forEach((purchase) => {
      const date = purchase.timestamp instanceof Date
        ? purchase.timestamp
        : new Date((purchase.timestamp as any).toMillis());

      const dateKey = date.toLocaleDateString('tr-TR', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      });

      if (!groups.has(dateKey)) {
        groups.set(dateKey, []);
      }
      groups.get(dateKey)!.push(purchase);
    });

    // Convert to array and sort by date (most recent first)
    return Array.from(groups.entries()).sort((a, b) => {
      const dateA = a[1][0].timestamp instanceof Date ? a[1][0].timestamp.getTime() : (a[1][0].timestamp as any).toMillis();
      const dateB = b[1][0].timestamp instanceof Date ? b[1][0].timestamp.getTime() : (b[1][0].timestamp as any).toMillis();
      return dateB - dateA;
    });
  }, [filteredAndSortedPurchases]);

  const handleEditModalClose = () => {
    setShowEditModal(false);
    setEditingPurchase(null);
    setEditingItemIndex(undefined);
  };

  if (loading) {
    return (
      <Card className="py-4">
        <CardContent>
          <div className="space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  if (purchases.length === 0) {
    return (
      <Card className="py-4">
        <CardContent>
          <div className="flex flex-col items-center justify-center py-8 sm:py-12 text-center">
            <ShoppingCart className="h-10 w-10 sm:h-12 sm:w-12 text-muted-foreground mb-3 sm:mb-4" />
            <h3 className="text-base sm:text-lg font-semibold mb-2">Satın Alma Bulunamadı</h3>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Bu tedarikçiden henüz satın alma yapılmamıştır.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <Card className="py-4">
        <CardHeader className="py-2 sm:py-4">
          <CardTitle className="text-base sm:text-lg">Satın Alma Geçmişi</CardTitle>

          {/* Filters */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mt-4">
            {/* Start Date */}
            <div>
              <Label htmlFor="startDate">Başlangıç Tarihi</Label>
              <Input
                id="startDate"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>

            {/* End Date */}
            <div>
              <Label htmlFor="endDate">Bitiş Tarihi</Label>
              <Input
                id="endDate"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>

            {/* Product Filter */}
            <div>
              <Label htmlFor="productFilter">Ürün Filtresi</Label>
              <Select value={productFilter} onValueChange={setProductFilter}>
                <SelectTrigger id="productFilter">
                  <SelectValue placeholder="Tüm Ürünler" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tüm Ürünler</SelectItem>
                  {availableProducts.map((product) => (
                    <SelectItem key={product.id} value={product.id}>
                      {product.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Sort Order */}
            <div>
              <Label htmlFor="sortOrder">Sıralama</Label>
              <Select value={sortOrder} onValueChange={(v) => setSortOrder(v as SortOrder)}>
                <SelectTrigger id="sortOrder">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="date-desc">Tarih (Yeni → Eski)</SelectItem>
                  <SelectItem value="date-asc">Tarih (Eski → Yeni)</SelectItem>
                  <SelectItem value="amount-desc">Tutar (Yüksek → Düşük)</SelectItem>
                  <SelectItem value="amount-asc">Tutar (Düşük → Yüksek)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="px-3 sm:px-6">
          <div className="space-y-6">
            {groupedPurchasesByDate.map(([dateKey, dayPurchases]) => {
              // Calculate daily total
              const dailyTotal = dayPurchases.reduce((sum, p) => sum + p.totalAmount, 0);
              const dailyItemCount = dayPurchases.reduce((sum, p) => sum + p.items.length, 0);

              return (
                <Card key={dateKey} className="py-3">
                  {/* Date Header */}
                  <CardHeader className="py-2 sm:py-3 px-3 sm:px-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="font-semibold text-sm sm:text-lg">{dateKey}</h3>
                        <p className="text-xs sm:text-sm text-muted-foreground">
                          {dayPurchases.length} alım • {dailyItemCount} ürün
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] sm:text-sm text-muted-foreground">Günlük</p>
                        <p className="text-base sm:text-xl font-bold">{formatCurrency(dailyTotal)}</p>
                      </div>
                    </div>
                  </CardHeader>

                  {/* Products table for this day */}
                  <CardContent className="pt-0">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Ürün</TableHead>
                          <TableHead className="text-right">Miktar</TableHead>
                          <TableHead className="text-right">Birim Fiyat</TableHead>
                          <TableHead className="text-right">Toplam</TableHead>
                          <TableHead>SKT</TableHead>
                          <TableHead className="text-right">İşlem</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {dayPurchases.map((purchase) =>
                          purchase.items.map((item, itemIndex) => {
                            const expiryDate = item.expiryDate
                              ? item.expiryDate instanceof Date
                                ? item.expiryDate
                                : new Date((item.expiryDate as any).toMillis())
                              : null;
                            const hasWarning = expiryDate && isExpiryDateWarning(expiryDate);
                            const expired = expiryDate && isExpired(expiryDate);

                            return (
                              <TableRow key={`${purchase.id}-${itemIndex}`}>
                                <TableCell className="font-medium">
                                  <button
                                    onClick={() => router.push(`/products/${item.productId}`)}
                                    className="text-primary hover:underline cursor-pointer text-left"
                                    title={item.productName}
                                  >
                                    {item.productName}
                                  </button>
                                </TableCell>
                                <TableCell className="text-right">
                                  {item.quantity}
                                </TableCell>
                                <TableCell className="text-right">
                                  {formatCurrency(item.unitCost)}
                                </TableCell>
                                <TableCell className="text-right">
                                  {formatCurrency(item.quantity * item.unitCost)}
                                </TableCell>
                                <TableCell>
                                  {expiryDate ? (
                                    <Badge
                                      variant={(expired || hasWarning) ? 'outline' : 'secondary'}
                                      className={(expired || hasWarning) ? 'border-orange-600 text-orange-600' : ''}
                                    >
                                      {expiryDate.toLocaleDateString('tr-TR')}
                                      {(expired || hasWarning) && (
                                        <AlertTriangle className="h-3 w-3 ml-1" />
                                      )}
                                    </Badge>
                                  ) : (
                                    <span className="text-muted-foreground">-</span>
                                  )}
                                </TableCell>
                                <TableCell className="text-right">
                                  <Button
                                    variant="outline"
                                    size="icon"
                                    onClick={() => {
                                      setEditingPurchase(purchase);
                                      setEditingItemIndex(itemIndex);
                                      setShowEditModal(true);
                                    }}
                                    className="h-8 w-8"
                                  >
                                    <Pencil className="h-3 w-3" />
                                  </Button>
                                </TableCell>
                              </TableRow>
                            );
                          })
                        )}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Summary */}
          {filteredAndSortedPurchases.length > 0 && (
            <div className="mt-6 pt-4 border-t">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div>
                  <p className="text-sm text-muted-foreground">Toplam Alım</p>
                  <p className="text-xl font-bold">{filteredAndSortedPurchases.length}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Toplam Tutar</p>
                  <p className="text-xl font-bold">
                    {formatCurrency(filteredAndSortedPurchases.reduce((sum, p) => sum + p.totalAmount, 0))}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Ortalama Alım</p>
                  <p className="text-xl font-bold">
                    {formatCurrency(
                      filteredAndSortedPurchases.reduce((sum, p) => sum + p.totalAmount, 0) /
                      filteredAndSortedPurchases.length
                    )}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Toplam Ürün</p>
                  <p className="text-xl font-bold">
                    {filteredAndSortedPurchases.reduce(
                      (sum, p) => sum + p.items.reduce((s, i) => s + i.quantity, 0),
                      0
                    )}
                  </p>
                </div>
              </div>
            </div>
          )}

          {filteredAndSortedPurchases.length === 0 && (
            <div className="text-center py-8">
              <p className="text-muted-foreground">
                Filtrelere uygun satın alma bulunamadı.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Edit Purchase Modal */}
      <EditPurchaseModal
        open={showEditModal}
        onOpenChange={handleEditModalClose}
        purchase={editingPurchase}
        editItemIndex={editingItemIndex}
        onSuccess={onPurchaseUpdated}
      />
    </>
  );
}
