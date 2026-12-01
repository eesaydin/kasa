"use client"

import { Download, Loader2, Package, TrendingUp, DollarSign, Percent, BarChart3 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { ResponsiveTable } from "@/components/ui/responsive-table"
import { useStockValueReport } from "@/hooks/use-reports"
import { generateStockValuePDF } from "@/lib/utils/stock-value-pdf"
import { formatCurrency, formatWholeNumber, formatPercentage } from "@/lib/utils/number-format"
import { calculateProfitMargin } from "@/lib/utils"
export function StockValueReport() {
  const { data, totalValue, totalRetailValue, loading, error } = useStockValueReport()

  // Calculate weighted averages for the summary
  const totalProfit = totalRetailValue - totalValue
  const weightedProfitMargin = totalRetailValue > 0 ? (totalProfit / totalRetailValue) * 100 : 0
  const weightedMarkup = totalValue > 0 ? (totalProfit / totalValue) * 100 : 0

  const handlePDFExport = () => {
    if (!data || data.length === 0) return
    generateStockValuePDF(data as any, totalValue, totalRetailValue)
  }

  return (
    <div className="space-y-6">
      {/* Loading State */}
      {loading && (
        <Card className="p-8 text-center">
          <Loader2 className="w-8 h-8 animate-spin mx-auto mb-3 text-primary" />
          <p className="text-muted-foreground">Rapor yükleniyor...</p>
        </Card>
      )}

      {/* Error State */}
      {error && (
        <Card className="p-6 border-red-500/30 bg-red-500/10">
          <p className="text-red-600 font-semibold">{error}</p>
        </Card>
      )}

      {/* Report Results */}
      {data && !loading && (
        <>
          {data.length === 0 ? (
            <Card className="p-8 text-center">
              <Package className="w-12 h-12 mx-auto mb-3 text-muted-foreground" />
              <p className="text-muted-foreground">Stokta ürün bulunamadı</p>
            </Card>
          ) : (
            <>
              {/* Summary Cards */}
              <Card className="p-4">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <Package className="w-8 h-8 text-muted-foreground" />
                    <div>
                      <p className="text-sm text-muted-foreground">Stok Değer Raporu</p>
                      <p className="text-2xl font-bold">{formatCurrency(totalValue)} maliyet</p>
                      <p className="text-sm text-muted-foreground">{data.length} ürün çeşidi</p>
                    </div>
                  </div>
                  <Button onClick={handlePDFExport} size="sm">
                    <Download className="h-4 w-4 mr-2" />
                    PDF İndir
                  </Button>
                </div>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
                  <div className="p-3 sm:p-4 bg-muted/50 rounded-lg">
                    <div className="flex items-center justify-between pb-1 sm:pb-2">
                      <span className="text-[10px] sm:text-sm font-medium truncate">Maliyet Değeri</span>
                      <DollarSign className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-muted-foreground flex-shrink-0" />
                    </div>
                    <div className="text-sm sm:text-2xl font-bold">{formatCurrency(totalValue)}</div>
                  </div>

                  <div className="p-3 sm:p-4 bg-muted/50 rounded-lg">
                    <div className="flex items-center justify-between pb-1 sm:pb-2">
                      <span className="text-[10px] sm:text-sm font-medium truncate">Satış Değeri</span>
                      <TrendingUp className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-blue-600 flex-shrink-0" />
                    </div>
                    <div className="text-sm sm:text-2xl font-bold text-blue-600">{formatCurrency(totalRetailValue)}</div>
                  </div>

                  <div className="p-3 sm:p-4 bg-muted/50 rounded-lg">
                    <div className="flex items-center justify-between pb-1 sm:pb-2">
                      <span className="text-[10px] sm:text-sm font-medium truncate">Tahmini Kar</span>
                      <BarChart3 className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-green-600 flex-shrink-0" />
                    </div>
                    <div className="text-sm sm:text-2xl font-bold text-green-600">{formatCurrency(totalProfit)}</div>
                  </div>

                  <div className="p-3 sm:p-4 bg-muted/50 rounded-lg">
                    <div className="flex items-center justify-between pb-1 sm:pb-2">
                      <span className="text-[10px] sm:text-sm font-medium truncate">Kar Marjı</span>
                      <Percent className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-muted-foreground flex-shrink-0" />
                    </div>
                    <div className="text-sm sm:text-2xl font-bold">{formatPercentage(weightedProfitMargin)}</div>
                  </div>
                </div>
              </Card>

              {/* Table */}
              <Card className="p-3 sm:p-6">
                <h3 className="text-sm sm:text-lg font-semibold mb-3 sm:mb-4">Stok Detayları</h3>

                <ResponsiveTable
                  columns={[
                    { key: "index", label: "#", render: (item) => item.index },
                    { key: "name", label: "Ürün Adı", render: (item) => <span className="font-medium">{item.name}</span> },
                    { key: "category", label: "Kategori", hideOnMobile: true, render: (item) => <span className="text-muted-foreground">{item.category}</span> },
                    {
                      key: "stock",
                      label: "Stok",
                      render: (item) => <span className="font-semibold">{formatWholeNumber(item.stock)} {item.unit}</span>
                    },
                    {
                      key: "averageCost",
                      label: "Birim Maliyet",
                      hideOnMobile: true,
                      render: (item) => (
                        <span className="text-muted-foreground">
                          {formatCurrency(item.averageCost)}
                        </span>
                      )
                    },
                    {
                      key: "salePrice",
                      label: "Satış Fiyatı",
                      hideOnMobile: true,
                      render: (item) => (
                        <span>
                          {formatCurrency(item.salePrice)}
                        </span>
                      )
                    },
                    {
                      key: "totalValue",
                      label: "Maliyet Değeri",
                      render: (item) => (
                        <span className="font-medium">
                          {formatCurrency(item.totalValue)}
                        </span>
                      )
                    },
                    {
                      key: "profitMargin",
                      label: "Kar Marjı",
                      hideOnMobile: true,
                      render: (item) => (
                        <span className="text-green-600 font-medium">
                          {formatPercentage(calculateProfitMargin(item.salePrice, item.averageCost))}
                        </span>
                      )
                    },
                  ]}
                  data={data.map((product, index) => ({
                    ...product,
                    index: index + 1,
                  }))}
                  itemKey={(item) => item.id}
                  emptyMessage="Stokta ürün bulunamadı"
                />

                {/* Total Row */}
                <div className="mt-4 p-4 bg-muted/50 rounded-lg border border-border">
                  <div className="flex flex-col sm:flex-row justify-between items-center gap-2">
                    <span className="font-medium text-muted-foreground">Genel Toplam</span>
                    <div className="flex gap-4">
                      <div className="text-right">
                        <p className="text-xs text-muted-foreground">Maliyet Değeri</p>
                        <p className="font-bold">{formatCurrency(totalValue)}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs text-muted-foreground">Satış Değeri</p>
                        <p className="font-bold text-blue-600">{formatCurrency(totalRetailValue)}</p>
                      </div>
                    </div>
                  </div>
                </div>
              </Card>
            </>
          )}
        </>
      )}
    </div>
  )
}
