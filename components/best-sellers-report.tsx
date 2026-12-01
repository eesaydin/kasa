"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { format } from "date-fns"
import { Download, Loader2, Trophy, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { ResponsiveTable } from "@/components/ui/responsive-table"
import { useBestSellersReport } from "@/hooks/use-reports"
import { generateBestSellersPDF } from "@/lib/utils/best-sellers-pdf"
import { formatCurrency, formatWholeNumber, formatPercentage } from "@/lib/utils/number-format"
import { ProductInspectorModal } from "@/components/product-inspector-modal"


export function BestSellersReport() {
  const router = useRouter()
  const [selectedDate, setSelectedDate] = useState<Date>(new Date())
  const [isRangeMode, setIsRangeMode] = useState(false)
  const [endDate, setEndDate] = useState<Date>(new Date())
  const [inspectorOpen, setInspectorOpen] = useState(false)

  // Derived dates for hook
  const startDateObj = selectedDate
  const endDateObj = isRangeMode ? endDate : selectedDate

  const { data, loading, error } = useBestSellersReport(startDateObj, endDateObj)

  const handlePDFExport = () => {
    if (!data || data.length === 0) return
    generateBestSellersPDF(data, startDateObj, endDateObj)
  }


  return (
    <div className="space-y-6">
      {/* Date Range Selection */}
      <Card className="p-4">
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <input
                type="checkbox"
                id="rangeMode"
                checked={isRangeMode}
                onChange={(e) => setIsRangeMode(e.target.checked)}
                className="h-4 w-4 rounded border-gray-300"
              />
              <label htmlFor="rangeMode" className="text-sm font-medium cursor-pointer">
                Tarih aralığı seç
              </label>
            </div>
            {/* Optional: Add quick export button here if desired, but sticking to logic */}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="text-sm font-medium">
                {isRangeMode ? "Başlangıç Tarihi" : "Tarih"}
              </label>
              <Input
                type="date"
                value={format(selectedDate, "yyyy-MM-dd")}
                onChange={(e) => setSelectedDate(new Date(e.target.value))}
                className="w-full mt-1"
              />
            </div>
            {isRangeMode && (
              <div>
                <label className="text-sm font-medium">Bitiş Tarihi</label>
                <Input
                  type="date"
                  value={format(endDate, "yyyy-MM-dd")}
                  onChange={(e) => setEndDate(new Date(e.target.value))}
                  className="w-full mt-1"
                />
              </div>
            )}
          </div>
        </div>
      </Card>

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
              <Trophy className="w-12 h-12 mx-auto mb-3 text-muted-foreground" />
              <p className="text-muted-foreground">Bu tarih aralığında satış bulunamadı</p>
            </Card>
          ) : (
            <>
              {/* Summary */}
              <Card className="p-3 sm:p-6">
                <div className="flex items-center justify-between mb-3 sm:mb-4">
                  <h3 className="text-sm sm:text-lg font-semibold text-foreground flex items-center gap-1.5 sm:gap-2">
                    <Trophy className="w-4 h-4 sm:w-5 sm:h-5 text-yellow-500" />
                    Satış Özeti
                  </h3>
                  <div className="flex gap-2">
                    <Button onClick={() => setInspectorOpen(true)} variant="outline" size="sm">
                      <Search className="h-4 w-4 mr-2" />
                      Ürün İncele
                    </Button>
                    <Button onClick={handlePDFExport} size="sm">
                      <Download className="h-4 w-4 mr-2" />
                      PDF İndir
                    </Button>
                  </div>
                </div>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
                  <div className="p-2.5 sm:p-4 bg-primary/5 rounded-lg border border-primary/10">
                    <p className="text-[10px] sm:text-sm font-medium text-muted-foreground">Toplam Çeşit</p>
                    <p className="text-lg sm:text-2xl font-bold text-primary">{data.length}</p>
                  </div>
                  <div className="p-2.5 sm:p-4 bg-primary/5 rounded-lg border border-primary/10">
                    <p className="text-[10px] sm:text-sm font-medium text-muted-foreground">Toplam Adet</p>
                    <p className="text-lg sm:text-2xl font-bold text-primary">
                      {formatWholeNumber(data.reduce((sum, item) => sum + item.quantitySold, 0))}
                    </p>
                  </div>
                  <div className="p-2.5 sm:p-4 bg-primary/5 rounded-lg border border-primary/10">
                    <p className="text-[10px] sm:text-sm font-medium text-muted-foreground">Toplam Ciro</p>
                    <div className="flex flex-col">
                      <p className="text-lg sm:text-2xl font-bold text-primary">
                        {formatCurrency(data.reduce((sum, item) => sum + item.totalRevenue, 0))}
                      </p>
                      <span className="text-[10px] sm:text-xs text-muted-foreground">
                        -{formatCurrency(data.reduce((sum, item) => sum + item.totalDiscount, 0))} İnd.
                      </span>
                    </div>
                  </div>
                  <div className="p-2.5 sm:p-4 bg-green-500/10 rounded-lg border border-green-500/20">
                    <p className="text-[10px] sm:text-sm font-medium text-muted-foreground">Toplam Kar</p>
                    <p className="text-lg sm:text-2xl font-bold text-green-600">
                      {formatCurrency(data.reduce((sum, item) => sum + item.totalProfit, 0))}
                    </p>
                  </div>
                </div>
              </Card>

              {/* Table */}
              <Card className="p-3 sm:p-6">
                <ResponsiveTable
                  columns={[
                    {
                      key: "index",
                      label: "#",
                      render: (item) => (
                        <>
                          {item.index === 1 && <Trophy className="w-4 h-4 text-yellow-500 inline mr-1" />}
                          {item.index}
                        </>
                      )
                    },
                    {
                      key: "productName",
                      label: "Ürün Adı",
                      render: (item) => (
                        item.productId === "summary" ? (
                          <span className="font-bold text-primary">TOPLAM / ORTALAMA</span>
                        ) : (
                          <button
                            onClick={() => router.push(`/products/${item.productId}`)}
                            className="font-medium text-primary hover:underline cursor-pointer text-left"
                          >
                            {item.productName}
                          </button>
                        )
                      )
                    },
                    {
                      key: "quantitySold",
                      label: "Satış Adedi",
                      render: (item) => <span className="font-semibold">{formatWholeNumber(item.quantitySold)}</span>
                    },
                    {
                      key: "totalRevenue",
                      label: "Toplam Ciro",
                      render: (item) => (
                        <span>
                          {formatCurrency(item.totalRevenue)}
                          {item.totalDiscount > 0 && (
                            <span className="text-red-500 text-xs ml-1">
                              (-{formatCurrency(item.totalDiscount)})
                            </span>
                          )}
                        </span>
                      )
                    },
                    {
                      key: "totalCost",
                      label: "Toplam Maliyet",
                      hideOnMobile: true,
                      render: (item) => (
                        <span className="text-muted-foreground">
                          {formatCurrency(item.totalCost)}
                        </span>
                      )
                    },
                    {
                      key: "totalProfit",
                      label: "Toplam Kar",
                      render: (item) => (
                        <span className={`font-semibold ${item.totalProfit >= 0 ? "text-green-600" : "text-red-600"}`}>
                          {formatCurrency(item.totalProfit)}
                        </span>
                      )
                    },
                    {
                      key: "profitMargin",
                      label: "Kar Marjı",
                      hideOnMobile: true,
                      render: (item) => {
                        const profitMargin = item.totalRevenue > 0
                          ? ((item.totalProfit / item.totalRevenue) * 100)
                          : 0
                        return <span>{formatPercentage(profitMargin)}</span>
                      }
                    },
                    {
                      key: "markup",
                      label: "Markup/ROI",
                      hideOnMobile: true,
                      render: (item) => {
                        const markup = item.totalCost > 0
                          ? ((item.totalProfit / item.totalCost) * 100)
                          : 0
                        return <span>{formatPercentage(markup)}</span>
                      }
                    },
                  ]}
                  data={data.map((item, index) => ({
                    ...item,
                    index: index + 1,
                  }))}
                  footer={(() => {
                    const totalRevenue = data.reduce((sum, item) => sum + item.totalRevenue, 0)
                    const totalCost = data.reduce((sum, item) => sum + item.totalCost, 0)
                    const totalProfit = data.reduce((sum, item) => sum + item.totalProfit, 0)
                    const quantitySold = data.reduce((sum, item) => sum + item.quantitySold, 0)
                    const totalDiscount = data.reduce((sum, item) => sum + item.totalDiscount, 0)

                    return {
                      productId: "summary",
                      productName: "TOPLAM",
                      quantitySold,
                      totalRevenue,
                      totalCost,
                      totalProfit,
                      totalDiscount,
                      index: null,
                    } as any
                  })()}
                  itemKey={(item) => item.productId}
                  emptyMessage="Bu tarih aralığında satış bulunamadı"
                />
              </Card>
            </>
          )}
        </>
      )}

      {/* Product Inspector Modal */}
      <ProductInspectorModal
        open={inspectorOpen}
        onOpenChange={setInspectorOpen}
      />
    </div>
  )
}
