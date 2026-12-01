import { Card } from '@/components/ui/card';
import { SupplierStats } from '@/lib/utils/supplier-stats';
import { TrendingUp, TrendingDown, Wallet, Activity } from 'lucide-react';
import { formatCurrency } from '@/lib/utils/number-format';

interface SupplierStatsCardsProps {
  stats: SupplierStats;
}

export default function SupplierStatsCards({ stats }: SupplierStatsCardsProps) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
      {/* Total Purchase Amount */}
      <Card className="p-3 sm:p-4">
        <div className="flex items-start justify-between">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] sm:text-xs text-muted-foreground mb-0.5">Toplam Alım</p>
            <p className="text-base sm:text-xl font-bold truncate">
              {formatCurrency(stats.totalPurchaseAmount)}
            </p>
            <p className="text-[10px] sm:text-xs text-muted-foreground mt-0.5">
              Tüm zamanlar
            </p>
          </div>
          <TrendingUp className="h-4 w-4 sm:h-5 sm:w-5 text-muted-foreground flex-shrink-0 ml-2" />
        </div>
      </Card>

      {/* Total Paid Amount */}
      <Card className="p-3 sm:p-4">
        <div className="flex items-start justify-between">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] sm:text-xs text-muted-foreground mb-0.5">Toplam Ödenen</p>
            <p className="text-base sm:text-xl font-bold truncate">
              {formatCurrency(stats.totalPaidAmount)}
            </p>
            <p className="text-[10px] sm:text-xs text-muted-foreground mt-0.5">
              Tüm ödemeler
            </p>
          </div>
          <TrendingDown className="h-4 w-4 sm:h-5 sm:w-5 text-muted-foreground flex-shrink-0 ml-2" />
        </div>
      </Card>

      {/* Current Balance (Debt) */}
      <Card className="p-3 sm:p-4">
        <div className="flex items-start justify-between">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] sm:text-xs text-muted-foreground mb-0.5">Kalan Borç</p>
            <p className={`text-base sm:text-xl font-bold ${stats.currentBalance > 0 ? 'text-orange-600' : ''}`}>
              {formatCurrency(stats.currentBalance)}
            </p>
            <p className="text-[10px] sm:text-xs text-muted-foreground mt-0.5">
              Güncel bakiye
            </p>
          </div>
          <Wallet className={`h-4 w-4 sm:h-5 sm:w-5 flex-shrink-0 ml-2 ${stats.currentBalance > 0 ? 'text-orange-600' : 'text-muted-foreground'}`} />
        </div>
      </Card>

      {/* Last 30 Days Activity */}
      <Card className="p-3 sm:p-4">
        <div className="flex items-start justify-between">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] sm:text-xs text-muted-foreground mb-0.5">Son 30 Gün</p>
            <p className="text-base sm:text-xl font-bold">
              {stats.last30DaysActivity.purchaseCount + stats.last30DaysActivity.paymentCount}
            </p>
            <p className="text-[10px] sm:text-xs text-muted-foreground mt-0.5">
              {stats.last30DaysActivity.purchaseCount} alım
            </p>
          </div>
          <Activity className="h-4 w-4 sm:h-5 sm:w-5 text-muted-foreground flex-shrink-0 ml-2" />
        </div>
      </Card>
    </div>
  );
}
