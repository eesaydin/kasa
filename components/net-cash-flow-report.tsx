"use client"

import { useState } from "react"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Download, ArrowDownCircle, ArrowUpCircle, Wallet } from "lucide-react"
import { useNetCashFlow } from "@/hooks/use-net-cash-flow"
import { startOfMonth, endOfMonth, format } from "date-fns"
import { cn } from "@/lib/utils"
import { generateNetCashFlowPDF } from "@/lib/utils/net-cash-flow-pdf"


export function NetCashFlowReport() {
    const [selectedDate, setSelectedDate] = useState<Date>(startOfMonth(new Date()))
    const [isRangeMode, setIsRangeMode] = useState(true) // Default to range mode for month view
    const [endDate, setEndDate] = useState<Date>(endOfMonth(new Date()))

    const startDate = selectedDate
    const { data, loading } = useNetCashFlow(startDate, isRangeMode ? endDate : startDate)

    const formatCurrency = (amount: number) => {
        return new Intl.NumberFormat("tr-TR", {
            style: "currency",
            currency: "TRY",
        }).format(amount)
    }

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
                        <Button
                            disabled={!data}
                            size="sm"
                            onClick={() => data && generateNetCashFlowPDF(data, startDate, isRangeMode ? endDate : startDate)}
                        >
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
                <div className="space-y-4 sm:space-y-6">
                    {/* Summary Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-6">
                        <Card className="p-3 sm:p-6 bg-green-50/50 border-green-100">
                            <div className="flex items-start justify-between">
                                <div className="min-w-0 flex-1">
                                    <p className="text-xs sm:text-sm font-medium text-green-600">Toplam Giriş</p>
                                    <h3 className="text-lg sm:text-2xl font-bold text-green-700 mt-1 sm:mt-2 truncate">{formatCurrency(data.inflows.total)}</h3>
                                </div>
                                <div className="p-1.5 sm:p-2 bg-green-100 rounded-lg flex-shrink-0 ml-2">
                                    <ArrowDownCircle className="h-4 w-4 sm:h-6 sm:w-6 text-green-600" />
                                </div>
                            </div>
                        </Card>

                        <Card className="p-3 sm:p-6 bg-red-50/50 border-red-100">
                            <div className="flex items-start justify-between">
                                <div className="min-w-0 flex-1">
                                    <p className="text-xs sm:text-sm font-medium text-red-600">Toplam Çıkış</p>
                                    <h3 className="text-lg sm:text-2xl font-bold text-red-700 mt-1 sm:mt-2 truncate">{formatCurrency(data.outflows.total)}</h3>
                                </div>
                                <div className="p-1.5 sm:p-2 bg-red-100 rounded-lg flex-shrink-0 ml-2">
                                    <ArrowUpCircle className="h-4 w-4 sm:h-6 sm:w-6 text-red-600" />
                                </div>
                            </div>
                        </Card>

                        <Card className={cn("p-3 sm:p-6 border-blue-100", data.netCashFlow >= 0 ? "bg-blue-50/50" : "bg-orange-50/50")}>
                            <div className="flex items-start justify-between">
                                <div className="min-w-0 flex-1">
                                    <p className={cn("text-xs sm:text-sm font-medium", data.netCashFlow >= 0 ? "text-blue-600" : "text-orange-600")}>
                                        Net Nakit
                                    </p>
                                    <h3 className={cn("text-lg sm:text-2xl font-bold mt-1 sm:mt-2 truncate", data.netCashFlow >= 0 ? "text-blue-700" : "text-orange-700")}>
                                        {formatCurrency(data.netCashFlow)}
                                    </h3>
                                </div>
                                <div className={cn("p-1.5 sm:p-2 rounded-lg flex-shrink-0 ml-2", data.netCashFlow >= 0 ? "bg-blue-100" : "bg-orange-100")}>
                                    <Wallet className={cn("h-4 w-4 sm:h-6 sm:w-6", data.netCashFlow >= 0 ? "text-blue-600" : "text-orange-600")} />
                                </div>
                            </div>
                        </Card>
                    </div>

                    {/* Detailed Table */}
                    <Card className="p-0 overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="w-full text-xs sm:text-sm">
                                <thead>
                                    <tr className="bg-muted">
                                        <th className="px-2 sm:px-4 py-2 sm:py-3 text-left font-semibold">İşlem Türü</th>
                                        <th className="px-2 sm:px-4 py-2 sm:py-3 text-right font-semibold">Tutar</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y">
                                    {/* INFLOWS */}
                                    <tr className="bg-green-50/30">
                                        <td colSpan={2} className="px-2 sm:px-4 py-1.5 sm:py-2 font-semibold text-green-700 text-[10px] sm:text-xs uppercase">
                                            Nakit Girişleri
                                        </td>
                                    </tr>
                                    <tr>
                                        <td className="px-2 sm:px-4 py-2 sm:py-3">
                                            <div className="font-medium text-xs sm:text-sm">Satış Gelirleri</div>
                                            <div className="text-[10px] sm:text-xs text-muted-foreground mt-0.5 hidden sm:block">
                                                Nakit: {formatCurrency(data.details.salesCash)} •
                                                Kart: {formatCurrency(data.details.salesCard)} •
                                                İnternet: {formatCurrency(data.details.salesInternet)}
                                            </div>
                                        </td>
                                        <td className="px-2 sm:px-4 py-2 sm:py-3 text-right font-medium text-green-600 text-xs sm:text-sm">
                                            +{formatCurrency(data.inflows.sales)}
                                        </td>
                                    </tr>
                                    <tr>
                                        <td className="px-2 sm:px-4 py-2 sm:py-3">
                                            <div className="font-medium text-xs sm:text-sm">Tahsilatlar</div>
                                            <div className="text-[10px] sm:text-xs text-muted-foreground mt-0.5 hidden sm:block">
                                                Nakit: {formatCurrency(data.details.collectionCash)} •
                                                Kart: {formatCurrency(data.details.collectionCard)} •
                                                EFT: {formatCurrency(data.details.collectionEft)}
                                            </div>
                                        </td>
                                        <td className="px-2 sm:px-4 py-2 sm:py-3 text-right font-medium text-green-600 text-xs sm:text-sm">
                                            +{formatCurrency(data.inflows.customerPayments)}
                                        </td>
                                    </tr>
                                    {data.inflows.otherIncome > 0 && (
                                        <tr>
                                            <td className="px-2 sm:px-4 py-2 sm:py-3 font-medium text-xs sm:text-sm">Diğer Gelirler</td>
                                            <td className="px-2 sm:px-4 py-2 sm:py-3 text-right font-medium text-green-600 text-xs sm:text-sm">
                                                +{formatCurrency(data.inflows.otherIncome)}
                                            </td>
                                        </tr>
                                    )}
                                    <tr className="bg-green-100/20 font-semibold">
                                        <td className="px-2 sm:px-4 py-2 sm:py-3 text-xs sm:text-sm">TOPLAM GİRİŞ</td>
                                        <td className="px-2 sm:px-4 py-2 sm:py-3 text-right text-green-700 text-xs sm:text-sm">
                                            {formatCurrency(data.inflows.total)}
                                        </td>
                                    </tr>

                                    {/* OUTFLOWS */}
                                    <tr className="bg-red-50/30">
                                        <td colSpan={2} className="px-2 sm:px-4 py-1.5 sm:py-2 font-semibold text-red-700 text-[10px] sm:text-xs uppercase">
                                            Nakit Çıkışları
                                        </td>
                                    </tr>
                                    <tr>
                                        <td className="px-2 sm:px-4 py-2 sm:py-3">
                                            <div className="font-medium text-xs sm:text-sm">Tedarikçi Ödemeleri</div>
                                            <div className="text-[10px] sm:text-xs text-muted-foreground mt-0.5 hidden sm:block">
                                                Nakit: {formatCurrency(data.details.supplierPaymentCash)} •
                                                EFT: {formatCurrency(data.details.supplierPaymentEft)} •
                                                Çek: {formatCurrency(data.details.supplierPaymentCheck)}
                                            </div>
                                        </td>
                                        <td className="px-2 sm:px-4 py-2 sm:py-3 text-right font-medium text-red-600 text-xs sm:text-sm">
                                            -{formatCurrency(data.outflows.supplierPayments)}
                                        </td>
                                    </tr>
                                    <tr>
                                        <td className="px-2 sm:px-4 py-2 sm:py-3 font-medium text-red-900 text-xs sm:text-sm">İşletme Giderleri</td>
                                        <td className="px-2 sm:px-4 py-2 sm:py-3 text-right font-medium text-red-600 text-xs sm:text-sm">
                                            -{formatCurrency(data.outflows.expenses)}
                                        </td>
                                    </tr>
                                    {data.outflows.refunds > 0 && (
                                        <tr>
                                            <td className="px-2 sm:px-4 py-2 sm:py-3 font-medium text-xs sm:text-sm">İade Ödemeleri</td>
                                            <td className="px-2 sm:px-4 py-2 sm:py-3 text-right font-medium text-red-600 text-xs sm:text-sm">
                                                -{formatCurrency(data.outflows.refunds)}
                                            </td>
                                        </tr>
                                    )}
                                    <tr className="bg-red-100/20 font-semibold">
                                        <td className="px-2 sm:px-4 py-2 sm:py-3 text-xs sm:text-sm">TOPLAM ÇIKIŞ</td>
                                        <td className="px-2 sm:px-4 py-2 sm:py-3 text-right text-red-700 text-xs sm:text-sm">
                                            -{formatCurrency(data.outflows.total)}
                                        </td>
                                    </tr>

                                    {/* NET */}
                                    <tr className="bg-muted/50 font-bold text-sm sm:text-lg">
                                        <td className="px-2 sm:px-4 py-3 sm:py-4">NET NAKİT</td>
                                        <td className={cn("px-2 sm:px-4 py-3 sm:py-4 text-right", data.netCashFlow >= 0 ? "text-blue-700" : "text-orange-700")}>
                                            {formatCurrency(data.netCashFlow)}
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </Card>
                </div>
            ) : (
                <div className="text-center py-12">
                    <p className="text-muted-foreground">Veri bulunamadı</p>
                </div>
            )}
        </div>
    )
}
