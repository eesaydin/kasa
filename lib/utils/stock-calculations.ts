import { Product, Purchase } from '@/types';

export interface StockStats {
  totalStockValue: number;
  totalProducts: number;
  lowStockCount: number;
  outOfStockCount: number;
  expiringItemsCount: number;
}

/**
 * Toplam stok değerini hesapla (stok × ortalama maliyet)
 */
export function calculateTotalStockValue(products: Product[]): number {
  return products.reduce((sum, product) => {
    return sum + (product.stock * product.averageCost);
  }, 0);
}

/**
 * Düşük stoklu ürünleri filtrele
 */
export function getLowStockProducts(products: Product[]): Product[] {
  return products.filter(
    (product) =>
      product.minStockLevel !== null &&
      product.stock > 0 &&
      product.stock <= product.minStockLevel &&
      !product.isArchived
  );
}

/**
 * Stok tükenen ürünleri filtrele
 */
export function getOutOfStockProducts(products: Product[]): Product[] {
  return products.filter(
    (product) => product.stock === 0 && !product.isArchived
  );
}

/**
 * SKT yaklaşan ürünleri bul (30 gün içinde)
 */
export function getExpiringProducts(purchases: Purchase[]): Array<{
  purchase: Purchase;
  item: any;
  product: string;
  daysUntilExpiry: number;
}> {
  const today = new Date();
  const thirtyDaysFromNow = new Date();
  thirtyDaysFromNow.setDate(today.getDate() + 30);

  const expiringItems: Array<{
    purchase: Purchase;
    item: any;
    product: string;
    daysUntilExpiry: number;
  }> = [];

  purchases.forEach((purchase) => {
    purchase.items.forEach((item) => {
      if (item.expiryDate) {
        const expiryDate = item.expiryDate instanceof Date ? item.expiryDate : (item.expiryDate as any).toDate();

        if (expiryDate >= today && expiryDate <= thirtyDaysFromNow) {
          const daysUntil = Math.ceil((expiryDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

          expiringItems.push({
            purchase,
            item,
            product: item.productName,
            daysUntilExpiry: daysUntil,
          });
        }
      }
    });
  });

  // Tarihe göre sırala (en yakın önce)
  return expiringItems.sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry);
}

/**
 * Tüm stok istatistiklerini hesapla
 */
export function calculateStockStats(
  products: Product[],
  purchases: Purchase[]
): StockStats {
  const activeProducts = products.filter((p) => !p.isArchived);

  return {
    totalStockValue: calculateTotalStockValue(activeProducts),
    totalProducts: activeProducts.length,
    lowStockCount: getLowStockProducts(activeProducts).length,
    outOfStockCount: getOutOfStockProducts(activeProducts).length,
    expiringItemsCount: getExpiringProducts(purchases).length,
  };
}

/**
 * Stok durumu badge rengi
 */
export function getStockStatusColor(product: Product): 'default' | 'warning' | 'error' {
  if (product.stock === 0) return 'error';

  if (product.minStockLevel !== null && product.stock <= product.minStockLevel) {
    return 'warning';
  }

  return 'default';
}

/**
 * Stok durumu metni
 */
export function getStockStatusText(product: Product): string {
  if (product.stock === 0) return 'Stok Yok';

  if (product.minStockLevel !== null && product.stock <= product.minStockLevel) {
    return 'Düşük Stok';
  }

  return 'Normal';
}
