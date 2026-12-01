'use client';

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
import { Package } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { formatCurrency, formatPercentage } from '@/lib/utils/number-format';

interface ProductsTabProps {
  products: Product[];
  loading: boolean;
}

export default function ProductsTab({ products, loading }: ProductsTabProps) {
  const router = useRouter();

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

  if (products.length === 0) {
    return (
      <Card className="py-4">
        <CardContent>
          <div className="flex flex-col items-center justify-center py-8 sm:py-12 text-center">
            <Package className="h-10 w-10 sm:h-12 sm:w-12 text-muted-foreground mb-3 sm:mb-4" />
            <h3 className="text-base sm:text-lg font-semibold mb-2">Ürün Bulunamadı</h3>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Bu tedarikçiye ait henüz ürün bulunmamaktadır.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="py-4">
      <CardHeader className="py-2 sm:py-4">
        <CardTitle className="text-base sm:text-lg">Tedarikçi Ürünleri ({products.length})</CardTitle>
      </CardHeader>
      <CardContent className="px-3 sm:px-6">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Ürün Adı</TableHead>
              <TableHead>Barkod</TableHead>
              <TableHead>Kategori</TableHead>
              <TableHead>Birim</TableHead>
              <TableHead className="text-right">Stok</TableHead>
              <TableHead className="text-right">Ort. Maliyet</TableHead>
              <TableHead className="text-right">Satış Fiyatı</TableHead>
              <TableHead className="text-right">Kar Marjı</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {products.map((product) => {
              const profitMargin = product.salePrice - product.averageCost;
              const profitPercentage =
                product.averageCost > 0
                  ? ((profitMargin / product.averageCost) * 100).toFixed(1)
                  : 0;

              return (
                <TableRow key={product.id}>
                  <TableCell className="font-medium">
                    <button
                      onClick={() => router.push(`/products/${product.id}`)}
                      className="text-primary hover:underline cursor-pointer text-left"
                      title={product.name}
                    >
                      {product.name}
                    </button>
                  </TableCell>
                  <TableCell>
                    {product.barcode || (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{product.category}</Badge>
                  </TableCell>
                  <TableCell>{product.unit}</TableCell>
                  <TableCell className="text-right">
                    <Badge
                      variant={
                        product.minStockLevel && product.stock <= product.minStockLevel
                          ? 'outline'
                          : 'secondary'
                      }
                      className={product.minStockLevel && product.stock <= product.minStockLevel ? 'border-orange-600 text-orange-600' : ''}
                    >
                      {product.stock}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    {formatCurrency(product.averageCost)}
                  </TableCell>
                  <TableCell className="text-right">
                    {formatCurrency(product.salePrice)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex flex-col items-end">
                      <span className="font-medium">
                        {formatCurrency(profitMargin)}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {formatPercentage(Number(profitPercentage))}
                      </span>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>

        {/* Summary */}
        <div className="mt-4 pt-4 border-t">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <p className="text-sm text-muted-foreground">Toplam Ürün</p>
              <p className="text-xl font-bold">{products.length}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Toplam Stok</p>
              <p className="text-xl font-bold">
                {products.reduce((sum, p) => sum + p.stock, 0)}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Ort. Maliyet</p>
              <p className="text-xl font-bold">
                {formatCurrency(products.reduce((sum, p) => sum + p.averageCost, 0) / products.length)}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Toplam Değer</p>
              <p className="text-xl font-bold">
                {formatCurrency(products.reduce((sum, p) => sum + p.stock * p.averageCost, 0))}
              </p>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
