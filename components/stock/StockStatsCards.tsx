import { Card } from '@/components/ui/card';
import { StockStats } from '@/lib/utils/stock-calculations';
import { Package, TrendingDown, AlertTriangle, Clock } from 'lucide-react';
import { formatCurrency } from '@/lib/utils/number-format';

interface StockStatsCardsProps {
  stats: StockStats;
}

export default function StockStatsCards({ stats }: StockStatsCardsProps) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
      {/* Toplam Stok Değeri */}
      <Card className="p-3 sm:p-4">
        <div className="flex items-start justify-between">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] sm:text-xs text-muted-foreground mb-0.5">Stok Değeri</p>
            <p className="text-base sm:text-xl font-bold truncate">
              {formatCurrency(stats.totalStockValue)}
            </p>
            <p className="text-[10px] sm:text-xs text-muted-foreground mt-0.5">
              {stats.totalProducts} ürün
            </p>
          </div>
          <Package className="h-4 w-4 sm:h-5 sm:w-5 text-blue-600 flex-shrink-0 ml-2" />
        </div>
      </Card>

      {/* Stoğu Tükenen */}
      <Card className="p-3 sm:p-4">
        <div className="flex items-start justify-between">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] sm:text-xs text-muted-foreground mb-0.5">Tükenen</p>
            <p className="text-base sm:text-xl font-bold text-red-600">
              {stats.outOfStockCount}
            </p>
            <p className="text-[10px] sm:text-xs text-muted-foreground mt-0.5">
              Stokta yok
            </p>
          </div>
          <TrendingDown className="h-4 w-4 sm:h-5 sm:w-5 text-red-600 flex-shrink-0 ml-2" />
        </div>
      </Card>

      {/* Düşük Stok */}
      <Card className="p-3 sm:p-4">
        <div className="flex items-start justify-between">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] sm:text-xs text-muted-foreground mb-0.5">Düşük Stok</p>
            <p className="text-base sm:text-xl font-bold text-yellow-600">
              {stats.lowStockCount}
            </p>
            <p className="text-[10px] sm:text-xs text-muted-foreground mt-0.5">
              Min. altında
            </p>
          </div>
          <AlertTriangle className="h-4 w-4 sm:h-5 sm:w-5 text-yellow-600 flex-shrink-0 ml-2" />
        </div>
      </Card>

      {/* SKT Yaklaşan */}
      <Card className="p-3 sm:p-4">
        <div className="flex items-start justify-between">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] sm:text-xs text-muted-foreground mb-0.5">SKT Yakın</p>
            <p className="text-base sm:text-xl font-bold text-orange-600">
              {stats.expiringItemsCount}
            </p>
            <p className="text-[10px] sm:text-xs text-muted-foreground mt-0.5">
              30 gün içinde
            </p>
          </div>
          <Clock className="h-4 w-4 sm:h-5 sm:w-5 text-orange-600 flex-shrink-0 ml-2" />
        </div>
      </Card>
    </div>
  );
}
