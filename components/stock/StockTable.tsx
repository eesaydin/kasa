'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Product } from '@/types';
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
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Package, Search, ArrowUpDown, ArrowUp, ArrowDown, Camera, Settings } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { getStockStatusColor, getStockStatusText } from '@/lib/utils/stock-calculations';
import { groupProductsByParent, sortProductGroups } from '@/lib/utils/product-grouping';
import { searchProductGroups } from '@/lib/search';
import { BarcodeScannerModal } from '@/components/barcode-scanner-modal';
import { calculateProfitMargin, calculateMarkup } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { useProductSearchRanking } from '@/contexts/product-search-ranking-context';

interface StockTableProps {
  products: Product[];
  loading: boolean;
  onAddStock?: (productId: string) => void;
}

type FilterType = 'all' | 'low-stock' | 'out-of-stock';

export default function StockTable({ products, loading, onAddStock }: StockTableProps) {
  const router = useRouter();
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [filterType, setFilterType] = useState<FilterType>('all');
  const [showBarcodeScanner, setShowBarcodeScanner] = useState(false);
  const { toast } = useToast();
  const { salesRankByProductId } = useProductSearchRanking();

  // Sorting state - Default: stock status (critical first)
  const [sortColumn, setSortColumn] = useState<string | null>('stockStatus');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');

  // Column visibility state
  const [visibleColumns, setVisibleColumns] = useState({
    avgCost: true,
    salePrice: false,
    stockValue: false,
    profitMargin: false,
    markup: false,
  });

  // Load column visibility from localStorage
  useEffect(() => {
    const saved = localStorage.getItem('stock-visible-columns');
    if (saved) {
      try {
        setVisibleColumns(JSON.parse(saved));
      } catch (e) {
        // Ignore parse errors
      }
    }
  }, []);

  // Save column visibility to localStorage
  useEffect(() => {
    localStorage.setItem('stock-visible-columns', JSON.stringify(visibleColumns));
  }, [visibleColumns]);

  // Kategorileri çıkar
  const categories = useMemo(() => {
    const cats = new Set(products.map((p) => p.category));
    return Array.from(cats).sort();
  }, [products]);

  // Sorting handler
  const handleSort = (column: string) => {
    if (sortColumn === column) {
      // Aynı kolona tıklanırsa yönü değiştir
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      // Yeni kolona geçilirse ascending başlat
      setSortColumn(column);
      setSortDirection('asc');
    }
  };

  // Barkod okuma handler
  const handleBarcodeScanned = (barcode: string) => {
    setSearchTerm(barcode);
    setShowBarcodeScanner(false);
    toast({
      title: 'Barkod Okundu',
      description: `Barkod: ${barcode}`,
    });
  };

  // Filtrelenmiş ve gruplandırılmış ürünler (parent-child hiyerarşisi ile)
  const groupedProducts = useMemo(() => {
    // Arşivlenmeyenleri filtrele
    let filtered = products.filter((p) => !p.isArchived);

    // Ürünleri parent-child gruplarına ayır
    let groups = groupProductsByParent(filtered);

    // Kategori filtresi
    if (categoryFilter !== 'all') {
      groups = groups.filter((group) => group.product.category === categoryFilter);
    }

    // Stok durumu filtresi
    if (filterType === 'low-stock') {
      groups = groups.filter((group) => {
        const p = group.product;
        return p.minStockLevel !== null && p.stock > 0 && p.stock <= p.minStockLevel;
      });
    } else if (filterType === 'out-of-stock') {
      groups = groups.filter((group) => group.product.stock === 0);
    }

    // Sıralama (sadece parent/standalone ürünler, child'lar parent ile birlikte hareket eder)
    if (sortColumn) {
      groups = sortProductGroups(groups, sortColumn, sortDirection);
    }

    // Arama filtresi (hem parent hem child'larda ara)
    if (searchTerm) {
      groups = searchProductGroups(groups, searchTerm, { salesRankByProductId });
    }

    return groups;
  }, [products, searchTerm, categoryFilter, filterType, sortColumn, sortDirection, salesRankByProductId]);

  if (loading) {
    return (
      <Card>
        <CardContent className="pt-6">
          <div className="space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="px-3 sm:px-6">
        <CardTitle className="text-base sm:text-lg">Stok Listesi</CardTitle>

        {/* Filtreler */}
        <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-5 gap-2 sm:gap-4 mt-3 sm:mt-4">
          {/* Arama */}
          <div className="col-span-2">
            <Label htmlFor="search" className="mb-1.5 sm:mb-2 text-xs sm:text-sm">Ara</Label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  id="search"
                  placeholder="Ürün adı veya barkod..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-8 h-10 text-base sm:text-sm"
                />
              </div>
              <Button
                variant="outline"
                size="icon"
                onClick={() => setShowBarcodeScanner(true)}
                title="Barkod Tarat"
                className="h-10 w-10 touch-manipulation"
              >
                <Camera className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Kategori Filtresi */}
          <div>
            <Label htmlFor="category" className="mb-1.5 sm:mb-2 text-xs sm:text-sm">Kategori</Label>
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger id="category" className="h-10">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm</SelectItem>
                {categories.map((cat) => (
                  <SelectItem key={cat} value={cat}>
                    {cat}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Durum Filtresi */}
          <div>
            <Label htmlFor="filter" className="mb-1.5 sm:mb-2 text-xs sm:text-sm">Durum</Label>
            <Select value={filterType} onValueChange={(v) => setFilterType(v as FilterType)}>
              <SelectTrigger id="filter" className="h-10">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tümü</SelectItem>
                <SelectItem value="low-stock">Düşük</SelectItem>
                <SelectItem value="out-of-stock">Yok</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Kolon Görünürlüğü */}
          <div>
            <Label className="mb-1.5 sm:mb-2 text-xs sm:text-sm">Sütunlar</Label>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" className="w-full justify-start h-10">
                  <Settings className="mr-2 h-4 w-4" />
                  <span className="truncate">Kolonlar</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuLabel>Görünür Sütunlar</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuCheckboxItem
                  checked={visibleColumns.avgCost}
                  onCheckedChange={(checked) =>
                    setVisibleColumns({ ...visibleColumns, avgCost: checked })
                  }
                >
                  Alış Fiyatı
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={visibleColumns.salePrice}
                  onCheckedChange={(checked) =>
                    setVisibleColumns({ ...visibleColumns, salePrice: checked })
                  }
                >
                  Satış Fiyatı
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={visibleColumns.stockValue}
                  onCheckedChange={(checked) =>
                    setVisibleColumns({ ...visibleColumns, stockValue: checked })
                  }
                >
                  Stok Değeri
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={visibleColumns.profitMargin}
                  onCheckedChange={(checked) =>
                    setVisibleColumns({ ...visibleColumns, profitMargin: checked })
                  }
                >
                  Kar Marjı %
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={visibleColumns.markup}
                  onCheckedChange={(checked) =>
                    setVisibleColumns({ ...visibleColumns, markup: checked })
                  }
                >
                  Markup/ROI %
                </DropdownMenuCheckboxItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </CardHeader>

      <CardContent className="px-3 sm:px-6">
        {groupedProducts.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 sm:py-12 text-center">
            <Package className="h-10 w-10 sm:h-12 sm:w-12 text-muted-foreground mb-3 sm:mb-4" />
            <h3 className="text-base sm:text-lg font-semibold mb-2">Ürün Bulunamadı</h3>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Arama kriterlerinize uygun ürün bulunamadı.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto -mx-3 sm:mx-0">
              <Table className="min-w-[600px] sm:min-w-full">
                <TableHeader>
                  <TableRow>
                    <TableHead>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 px-2 hover:bg-muted"
                        onClick={() => handleSort('name')}
                      >
                        Ürün Adı
                        {sortColumn === 'name' ? (
                          sortDirection === 'asc' ? (
                            <ArrowUp className="ml-2 h-4 w-4" />
                          ) : (
                            <ArrowDown className="ml-2 h-4 w-4" />
                          )
                        ) : (
                          <ArrowUpDown className="ml-2 h-4 w-4 opacity-50" />
                        )}
                      </Button>
                    </TableHead>
                    <TableHead className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 px-2 hover:bg-muted"
                        onClick={() => handleSort('stock')}
                      >
                        Stok
                        {sortColumn === 'stock' ? (
                          sortDirection === 'asc' ? (
                            <ArrowUp className="ml-2 h-4 w-4" />
                          ) : (
                            <ArrowDown className="ml-2 h-4 w-4" />
                          )
                        ) : (
                          <ArrowUpDown className="ml-2 h-4 w-4 opacity-50" />
                        )}
                      </Button>
                    </TableHead>
                    {visibleColumns.avgCost && (
                      <TableHead className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 px-2 hover:bg-muted"
                          onClick={() => handleSort('cost')}
                        >
                          Alış Fiyatı
                          {sortColumn === 'cost' ? (
                            sortDirection === 'asc' ? (
                              <ArrowUp className="ml-2 h-4 w-4" />
                            ) : (
                              <ArrowDown className="ml-2 h-4 w-4" />
                            )
                          ) : (
                            <ArrowUpDown className="ml-2 h-4 w-4 opacity-50" />
                          )}
                        </Button>
                      </TableHead>
                    )}
                    {visibleColumns.salePrice && (
                      <TableHead className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 px-2 hover:bg-muted"
                          onClick={() => handleSort('price')}
                        >
                          Satış Fiyatı
                          {sortColumn === 'price' ? (
                            sortDirection === 'asc' ? (
                              <ArrowUp className="ml-2 h-4 w-4" />
                            ) : (
                              <ArrowDown className="ml-2 h-4 w-4" />
                            )
                          ) : (
                            <ArrowUpDown className="ml-2 h-4 w-4 opacity-50" />
                          )}
                        </Button>
                      </TableHead>
                    )}
                    {visibleColumns.stockValue && (
                      <TableHead className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 px-2 hover:bg-muted"
                          onClick={() => handleSort('value')}
                        >
                          Stok Değeri
                          {sortColumn === 'value' ? (
                            sortDirection === 'asc' ? (
                              <ArrowUp className="ml-2 h-4 w-4" />
                            ) : (
                              <ArrowDown className="ml-2 h-4 w-4" />
                            )
                          ) : (
                            <ArrowUpDown className="ml-2 h-4 w-4 opacity-50" />
                          )}
                        </Button>
                      </TableHead>
                    )}
                    {visibleColumns.profitMargin && (
                      <TableHead className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 px-2 hover:bg-muted"
                          onClick={() => handleSort('profitMargin')}
                        >
                          Kar Marjı
                          {sortColumn === 'profitMargin' ? (
                            sortDirection === 'asc' ? (
                              <ArrowUp className="ml-2 h-4 w-4" />
                            ) : (
                              <ArrowDown className="ml-2 h-4 w-4" />
                            )
                          ) : (
                            <ArrowUpDown className="ml-2 h-4 w-4 opacity-50" />
                          )}
                        </Button>
                      </TableHead>
                    )}
                    {visibleColumns.markup && (
                      <TableHead className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 px-2 hover:bg-muted"
                          onClick={() => handleSort('markup')}
                        >
                          Markup/ROI
                          {sortColumn === 'markup' ? (
                            sortDirection === 'asc' ? (
                              <ArrowUp className="ml-2 h-4 w-4" />
                            ) : (
                              <ArrowDown className="ml-2 h-4 w-4" />
                            )
                          ) : (
                            <ArrowUpDown className="ml-2 h-4 w-4 opacity-50" />
                          )}
                        </Button>
                      </TableHead>
                    )}
                    <TableHead>Durum</TableHead>
                    <TableHead className="text-right">İşlem</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {groupedProducts.map(({ product, children, isParent, isOrphan }) => {
                    const stockValue = product.stock * product.averageCost;
                    const statusColor = getStockStatusColor(product);
                    const statusText = getStockStatusText(product);

                    return (
                      <React.Fragment key={product.id}>
                        {/* Parent/Standalone Row */}
                        <TableRow className={isParent ? "border-b-0" : ""}>
                          <TableCell className="max-w-[370px]">
                            <button
                              onClick={() => router.push(`/products/${product.id}`)}
                              className={`text-primary hover:underline cursor-pointer text-left truncate ${isParent ? 'font-semibold' : ''
                                }`}
                              title={product.name}
                            >
                              {product.name}
                            </button>
                            {product.barcode && (
                              <div className="text-xs text-muted-foreground truncate mt-0.5">
                                {product.barcode}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <span className="font-medium">{product.stock}</span>
                            <span className="text-xs text-muted-foreground ml-1">
                              {product.unit}
                            </span>
                          </TableCell>
                          {visibleColumns.avgCost && (
                            <TableCell className="text-right">
                              ₺{product.averageCost.toFixed(2)}
                            </TableCell>
                          )}
                          {visibleColumns.salePrice && (
                            <TableCell className="text-right">
                              ₺{product.salePrice.toFixed(2)}
                            </TableCell>
                          )}
                          {visibleColumns.stockValue && (
                            <TableCell className="text-right font-medium">
                              ₺{stockValue.toFixed(2)}
                            </TableCell>
                          )}
                          {visibleColumns.profitMargin && (
                            <TableCell className="text-right font-medium text-green-600">
                              %{calculateProfitMargin(product.salePrice, product.averageCost).toFixed(1)}
                            </TableCell>
                          )}
                          {visibleColumns.markup && (
                            <TableCell className="text-right font-medium text-blue-600">
                              %{calculateMarkup(product.salePrice, product.averageCost).toFixed(1)}
                            </TableCell>
                          )}
                          <TableCell>
                            <Badge
                              variant={
                                statusColor === 'error'
                                  ? 'destructive'
                                  : statusColor === 'warning'
                                    ? 'default'
                                    : 'secondary'
                              }
                            >
                              {statusText}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            {onAddStock && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => onAddStock(product.id)}
                                className="h-8 text-xs sm:text-sm touch-manipulation"
                              >
                                <span className="hidden sm:inline">Stok Ekle</span>
                                <span className="sm:hidden">+</span>
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>

                        {/* Child Rows */}
                        {children.map((child, childIndex) => {
                          const childStockValue = child.stock * child.averageCost;
                          const childStatusColor = getStockStatusColor(child);
                          const childStatusText = getStockStatusText(child);

                          return (
                            <TableRow
                              key={child.id}
                              className="bg-muted/20 hover:bg-muted/40"
                            >
                              <TableCell className="max-w-[370px] pl-12 relative">
                                <div className="relative">
                                  {/* L-shaped connection line */}
                                  <div className="absolute -left-5 top-0 w-px h-1/2 bg-border"></div>
                                  <div className="absolute -left-5 top-1/2 w-5 h-px bg-border"></div>
                                  <button
                                    onClick={() => router.push(`/products/${child.id}`)}
                                    className="text-primary hover:underline cursor-pointer text-left truncate text-sm"
                                    title={child.name}
                                  >
                                    {child.name}
                                  </button>
                                  {child.barcode && (
                                    <div className="text-xs text-muted-foreground truncate mt-0.5">
                                      {child.barcode}
                                    </div>
                                  )}
                                </div>
                              </TableCell>
                              <TableCell className="text-right">
                                <span className="text-sm">{child.stock}</span>
                                <span className="text-xs text-muted-foreground ml-1">
                                  {child.unit}
                                </span>
                              </TableCell>
                              {visibleColumns.avgCost && (
                                <TableCell className="text-right text-sm">
                                  ₺{child.averageCost.toFixed(2)}
                                </TableCell>
                              )}
                              {visibleColumns.salePrice && (
                                <TableCell className="text-right text-sm">
                                  ₺{child.salePrice.toFixed(2)}
                                </TableCell>
                              )}
                              {visibleColumns.stockValue && (
                                <TableCell className="text-right text-sm">
                                  ₺{childStockValue.toFixed(2)}
                                </TableCell>
                              )}
                              {visibleColumns.profitMargin && (
                                <TableCell className="text-right text-sm text-green-600">
                                  %{calculateProfitMargin(child.salePrice, child.averageCost).toFixed(1)}
                                </TableCell>
                              )}
                              {visibleColumns.markup && (
                                <TableCell className="text-right text-sm text-blue-600">
                                  %{calculateMarkup(child.salePrice, child.averageCost).toFixed(1)}
                                </TableCell>
                              )}
                              <TableCell>
                                <Badge
                                  variant={
                                    childStatusColor === 'error'
                                      ? 'destructive'
                                      : childStatusColor === 'warning'
                                        ? 'default'
                                        : 'secondary'
                                  }
                                  className="text-xs"
                                >
                                  {childStatusText}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-right">
                                {onAddStock && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => onAddStock(child.id)}
                                    className="h-8 text-xs"
                                  >
                                    Stok Ekle
                                  </Button>
                                )}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </React.Fragment>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            {/* Özet */}
            <div className="mt-4 sm:mt-6 pt-3 sm:pt-4 border-t">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-4">
                <div>
                  <p className="text-[10px] sm:text-sm text-muted-foreground">Ürün</p>
                  <p className="text-base sm:text-xl font-bold">
                    {groupedProducts.reduce((sum, g) => sum + 1 + g.children.length, 0)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] sm:text-sm text-muted-foreground">Stok</p>
                  <p className="text-base sm:text-xl font-bold">
                    {groupedProducts.reduce((sum, g) => {
                      const parentStock = g.product.stock;
                      const childStock = g.children.reduce((cSum, c) => cSum + c.stock, 0);
                      return sum + parentStock + childStock;
                    }, 0)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] sm:text-sm text-muted-foreground">Alış Fiyatı</p>
                  <p className="text-base sm:text-xl font-bold">
                    ₺
                    {(() => {
                      const totalProducts = groupedProducts.reduce((sum, g) => sum + 1 + g.children.length, 0);
                      if (totalProducts === 0) return '0.00';
                      const totalCost = groupedProducts.reduce((sum, g) => {
                        const parentCost = g.product.averageCost;
                        const childCost = g.children.reduce((cSum, c) => cSum + c.averageCost, 0);
                        return sum + parentCost + childCost;
                      }, 0);
                      return (totalCost / totalProducts).toFixed(2);
                    })()}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] sm:text-sm text-muted-foreground">Toplam</p>
                  <p className="text-base sm:text-xl font-bold">
                    ₺
                    {groupedProducts.reduce((sum, g) => {
                      const parentValue = g.product.stock * g.product.averageCost;
                      const childValue = g.children.reduce((cSum, c) => cSum + (c.stock * c.averageCost), 0);
                      return sum + parentValue + childValue;
                    }, 0).toFixed(2)}
                  </p>
                </div>
              </div>
            </div>
          </>
        )}
      </CardContent>

      {/* Barcode Scanner Modal */}
      <BarcodeScannerModal
        open={showBarcodeScanner}
        onOpenChange={setShowBarcodeScanner}
        onScan={handleBarcodeScanned}
      />
    </Card>
  );
}
