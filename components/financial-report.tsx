"use client"

import { useState } from "react"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Download } from "lucide-react"
import { useFinancialReport } from "@/hooks/use-financial-report"
import { format } from "date-fns"
import { tr } from "date-fns/locale"
import { generateFinancialReportPDF, FinancialPDFExportOptions } from "@/lib/utils/financial-report-pdf"
import { FinancialPDFExportModal } from "@/components/financial-pdf-export-modal"



interface FinancialReportProps {
  onBack: () => void
}

export function FinancialReport({ onBack }: FinancialReportProps) {
  const [selectedDate, setSelectedDate] = useState<Date>(new Date())
  const [isRangeMode, setIsRangeMode] = useState(false)
  const [endDate, setEndDate] = useState<Date>(new Date())
  const [isPDFModalOpen, setIsPDFModalOpen] = useState(false)

  const startDate = selectedDate
  const { data, loading } = useFinancialReport(startDate, isRangeMode ? endDate : startDate)

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("tr-TR", {
      style: "currency",
      currency: "TRY",
    }).format(amount)
  }

  const formatPercentage = (value: number) => {
    return `%${value.toFixed(2)}`
  }

  const getTitle = () => {
    if (!isRangeMode) {
      return `Günlük Finansal Rapor - ${format(selectedDate, "d MMMM yyyy", { locale: tr })}`
    } else {
      return `Finansal Dönem Raporu - ${format(startDate, "d MMM", { locale: tr })} - ${format(endDate, "d MMM yyyy", { locale: tr })}`
    }
  }

  const getDateRangeText = () => {
    if (!isRangeMode) {
      return format(selectedDate, "d MMMM yyyy", { locale: tr })
    } else {
      return `${format(startDate, "d MMM", { locale: tr })} - ${format(endDate, "d MMM yyyy", { locale: tr })}`
    }
  }

  const handleOpenPDFModal = () => {
    if (data) {
      setIsPDFModalOpen(true)
    }
  }

  const handleExportPDF = async (options: FinancialPDFExportOptions) => {
    if (data) {
      generateFinancialReportPDF(data, startDate, isRangeMode ? endDate : startDate, options)
    }
  }

  const showDailyAverage = isRangeMode

  return (
    <div className="space-y-6">
      <Card className="">
        <div className="flex flex-col gap-4 p-4">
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
            <Button onClick={handleOpenPDFModal} disabled={!data} size="sm">
              <Download className="h-4 w-4 mr-2" />
              PDF İndir
            </Button>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="text-sm font-medium">
                {isRangeMode ? "Başlangıç Tarihi" : "Tarih"}
              </label>
              <input
                type="date"
                value={format(selectedDate, "yyyy-MM-dd")}
                onChange={(e) => setSelectedDate(new Date(e.target.value))}
                className="w-full mt-1 px-3 py-2 border rounded-md"
              />
            </div>
            {isRangeMode && (
              <div>
                <label className="text-sm font-medium">Bitiş Tarihi</label>
                <input
                  type="date"
                  value={format(endDate, "yyyy-MM-dd")}
                  onChange={(e) => setEndDate(new Date(e.target.value))}
                  className="w-full mt-1 px-3 py-2 border rounded-md"
                />
              </div>
            )}
          </div>
        </div>
      </Card>

      {loading ? (
        <div className="text-center py-12">
          <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-current border-r-transparent"></div>
          <p className="mt-4 text-muted-foreground">Veriler yükleniyor...</p>
        </div>
      ) : data ? (
        <Card className="p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full table-fixed">
              <tbody className="divide-y divide-border">
                {/* SATIŞ PERFORMANSI */}
                <tr className="bg-muted/50">
                  <td colSpan={2} className="px-2 md:px-4 py-2 font-semibold text-xs md:text-sm uppercase">
                    Satış Performansı
                  </td>
                </tr>
                <tr className="hover:bg-muted/30">
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm font-medium">Toplam Ciro</td>
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm text-right font-semibold whitespace-nowrap">
                    {formatCurrency(data.sales.total)}
                  </td>
                </tr>
                <tr className="hover:bg-muted/30">
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm font-medium">Toplam İndirim</td>
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm text-right text-red-500 font-semibold whitespace-nowrap">
                    -{formatCurrency(data.totalDiscount)}
                  </td>
                </tr>
                <tr className="hover:bg-muted/30">
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm pl-4 md:pl-8">Nakit</td>
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm text-right whitespace-nowrap">
                    {formatCurrency(data.sales.cash)}
                  </td>
                </tr>
                <tr className="hover:bg-muted/30">
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm pl-4 md:pl-8">Kart</td>
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm text-right whitespace-nowrap">
                    {formatCurrency(data.sales.card)}
                  </td>
                </tr>
                <tr className="hover:bg-muted/30">
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm pl-4 md:pl-8">İnternet</td>
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm text-right whitespace-nowrap">
                    {formatCurrency(data.sales.internet)}
                  </td>
                </tr>
                {data.sales.trendyol > 0 && (
                  <tr className="hover:bg-muted/30 text-muted-foreground">
                    <td className="px-2 md:px-4 py-1 text-[10px] md:text-xs pl-8 md:pl-12">↳ Trendyol</td>
                    <td className="px-2 md:px-4 py-1 text-[10px] md:text-xs text-right whitespace-nowrap">
                      {formatCurrency(data.sales.trendyol)}
                    </td>
                  </tr>
                )}
                {data.sales.getir > 0 && (
                  <tr className="hover:bg-muted/30 text-muted-foreground">
                    <td className="px-2 md:px-4 py-1 text-[10px] md:text-xs pl-8 md:pl-12">↳ Getir</td>
                    <td className="px-2 md:px-4 py-1 text-[10px] md:text-xs text-right whitespace-nowrap">
                      {formatCurrency(data.sales.getir)}
                    </td>
                  </tr>
                )}
                {data.sales.yemeksepeti > 0 && (
                  <tr className="hover:bg-muted/30 text-muted-foreground">
                    <td className="px-2 md:px-4 py-1 text-[10px] md:text-xs pl-8 md:pl-12">↳ Yemeksepeti</td>
                    <td className="px-2 md:px-4 py-1 text-[10px] md:text-xs text-right whitespace-nowrap">
                      {formatCurrency(data.sales.yemeksepeti)}
                    </td>
                  </tr>
                )}
                {/* Calculate other platforms separately if needed, or just show remaining */}
                {data.sales.internet - data.sales.trendyol - data.sales.getir - data.sales.yemeksepeti > 0 && (
                  <tr className="hover:bg-muted/30 text-muted-foreground">
                    <td className="px-2 md:px-4 py-1 text-[10px] md:text-xs pl-8 md:pl-12">↳ Diğer Platformlar</td>
                    <td className="px-2 md:px-4 py-1 text-[10px] md:text-xs text-right whitespace-nowrap">
                      {formatCurrency(data.sales.internet - data.sales.trendyol - data.sales.getir - data.sales.yemeksepeti)}
                    </td>
                  </tr>
                )}
                <tr className="hover:bg-muted/30">
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm pl-4 md:pl-8">Kredili</td>
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm text-right whitespace-nowrap">
                    {formatCurrency(data.sales.credit)}
                  </td>
                </tr>

                <tr className="hover:bg-muted/30">
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm font-medium">İşlem Adedi</td>
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm text-right whitespace-nowrap">
                    {data.transactionCount}
                  </td>
                </tr>
                <tr className="hover:bg-muted/30">
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm font-medium">Ort. Sepet</td>
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm text-right whitespace-nowrap">
                    {formatCurrency(data.averageBasket)}
                  </td>
                </tr>
                {showDailyAverage && (
                  <>
                    <tr className="hover:bg-muted/30">
                      <td className="px-2 md:px-4 py-2 text-xs md:text-sm font-medium">Günlük Ort.</td>
                      <td className="px-2 md:px-4 py-2 text-xs md:text-sm text-right whitespace-nowrap">
                        {formatCurrency(data.dailyAverage)}
                      </td>
                    </tr>
                    <tr
                      className="hover:bg-muted/30"
                      title="Satış yapılan günlerdeki günlük kar marjlarının basit ortalaması"
                    >
                      <td className="px-2 md:px-4 py-2 text-xs md:text-sm font-medium">Günlük Ort. Kar Marjı</td>
                      <td className="px-2 md:px-4 py-2 text-xs md:text-sm text-right whitespace-nowrap">
                        {formatPercentage(data.averageDailyProfitMargin)}
                      </td>
                    </tr>
                    <tr
                      className="hover:bg-muted/30"
                      title="Satış yapılan ve maliyeti olan günlerdeki günlük markup değerlerinin basit ortalaması"
                    >
                      <td className="px-2 md:px-4 py-2 text-xs md:text-sm font-medium">Günlük Ort. Markup</td>
                      <td className="px-2 md:px-4 py-2 text-xs md:text-sm text-right whitespace-nowrap">
                        {formatPercentage(data.averageDailyMarkup)}
                      </td>
                    </tr>
                  </>
                )}

                {/* MALİYETLER & GİDERLER */}
                <tr className="bg-muted/50">
                  <td colSpan={2} className="px-2 md:px-4 py-2 font-semibold text-xs md:text-sm uppercase">
                    Maliyetler & Giderler
                  </td>
                </tr>
                <tr className="hover:bg-muted/30">
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm font-medium">SMM</td>
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm text-right whitespace-nowrap">
                    {formatCurrency(data.totalCost)}
                  </td>
                </tr>

                <tr className="hover:bg-muted/30">
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm font-medium">İadeler</td>
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm text-right whitespace-nowrap">
                    {formatCurrency(data.totalRefunds)}
                  </td>
                </tr>
                <tr className="hover:bg-muted/30">
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm font-medium">İade Maliyet</td>
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm text-right whitespace-nowrap">
                    {formatCurrency(data.totalRefundCost)}
                  </td>
                </tr>

                {/* KASA AKIŞI */}
                <tr className="bg-muted/50">
                  <td colSpan={2} className="px-2 md:px-4 py-2 font-semibold text-xs md:text-sm uppercase">
                    Kasa Akışı
                  </td>
                </tr>
                <tr className="hover:bg-muted/30">
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm font-medium">Kasa Giriş</td>
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm text-right whitespace-nowrap">
                    {formatCurrency(data.cashFlow)}
                  </td>
                </tr>
                <tr className="hover:bg-muted/30">
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm font-bold">İadeler (Nakit/Kart)</td>
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm text-right whitespace-nowrap">
                    {formatCurrency(data.cashRefunds)}
                  </td>
                </tr>
                <tr className="hover:bg-muted/30 bg-blue-50">
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm font-bold">Net Kasa</td>
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm text-right font-bold text-blue-600 whitespace-nowrap">
                    {formatCurrency(data.netCash)}
                  </td>
                </tr>
                <tr>
                  <td colSpan={2} className="px-2 md:px-4 py-1.5 text-[10px] md:text-xs bg-yellow-50 text-yellow-800">
                    Kredili satışlar kasa akışına dahil değildir
                  </td>
                </tr>

                {/* KARLILIK */}
                <tr className="bg-muted/50">
                  <td colSpan={2} className="px-2 md:px-4 py-2 font-semibold text-xs md:text-sm uppercase">
                    Karlılık
                  </td>
                </tr>
                <tr className="hover:bg-muted/30">
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm font-medium">Brüt Kar</td>
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm text-right whitespace-nowrap">
                    {formatCurrency(data.grossProfit)}
                  </td>
                </tr>
                <tr className="hover:bg-muted/30 bg-green-50">
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm font-bold">Net Kar</td>
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm text-right font-bold text-green-600 whitespace-nowrap">
                    {formatCurrency(data.netProfit)}
                  </td>
                </tr>
                <tr className="hover:bg-muted/30">
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm font-medium">Kar Marjı</td>
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm text-right whitespace-nowrap">
                    {formatPercentage(data.profitMargin)}
                  </td>
                </tr>
                <tr className="hover:bg-muted/30">
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm font-medium">ROI/Markup</td>
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm text-right whitespace-nowrap">
                    {formatPercentage(data.markup)}
                  </td>
                </tr>

                {/* NET KAR HESAPLAMA DETAYI */}
                <tr className="bg-muted/50">
                  <td colSpan={2} className="px-2 md:px-4 py-2 font-semibold text-xs md:text-sm uppercase">
                    Hesaplama
                  </td>
                </tr>
                <tr className="hover:bg-muted/30">
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm">Ciro</td>
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm text-right whitespace-nowrap">
                    {formatCurrency(data.sales.total)}
                  </td>
                </tr>

                <tr className="hover:bg-muted/30">
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm">- SMM</td>
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm text-right whitespace-nowrap">
                    {formatCurrency(data.totalCost)}
                  </td>
                </tr>
                <tr className="hover:bg-muted/30">
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm">= Brüt Kar</td>
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm text-right whitespace-nowrap">
                    {formatCurrency(data.grossProfit)}
                  </td>
                </tr>

                <tr className="hover:bg-muted/30">
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm">- İadeler</td>
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm text-right whitespace-nowrap">
                    {formatCurrency(data.totalRefunds)}
                  </td>
                </tr>
                <tr className="hover:bg-muted/30">
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm">+ İade Maliyet</td>
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm text-right whitespace-nowrap">
                    {formatCurrency(data.totalRefundCost)}
                  </td>
                </tr>
                <tr className="bg-green-50 font-bold">
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm">= Net Kar</td>
                  <td className="px-2 md:px-4 py-2 text-xs md:text-sm text-right text-green-600 whitespace-nowrap">
                    {formatCurrency(data.netProfit)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <div className="text-center py-12">
          <p className="text-muted-foreground">Veri bulunamadı</p>
        </div>
      )}
      <FinancialPDFExportModal
        open={isPDFModalOpen}
        onOpenChange={setIsPDFModalOpen}
        onExport={handleExportPDF}
        dateRange={getDateRangeText()}
      />
    </div>
  )
}
