"use client"

import { useState, useEffect, useMemo, useCallback } from "react"
import { useRouter } from "next/navigation"
import { format } from "date-fns"
import { tr } from "date-fns/locale"
import { Button } from "@/components/ui/button"
import { Loader2, Search, Download, X, CreditCard, Banknote, Receipt, Store, Globe, ChevronRight } from "lucide-react"
import { usePaginatedSales } from "@/hooks/use-sales"
import { useAuth } from "@/contexts/auth-context"
import { Sale, SaleChannel } from "@/types"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { formatCurrency } from "@/lib/utils/number-format"
import { Checkbox } from "@/components/ui/checkbox"
import { useAppHeader } from "@/contexts/app-header-context"
import { searchSales } from "@/lib/search"
import { OnlineSaleMark } from "@/components/online-orders/online-sale-mark"
import { useOnlineOrders } from "@/contexts/online-orders-context"

// Helper function to convert Timestamp to Date
const toDate = (timestamp: any): Date => {
  if (!timestamp) return new Date()
  if (timestamp instanceof Date) return timestamp
  if (timestamp.toDate) return timestamp.toDate()
  return new Date()
}

type StatusTab = "all" | "completed" | "refunded" | "discounted" | "credit"

export default function SalesListPage() {
  const [searchText, setSearchText] = useState("")
  const [startDate, setStartDate] = useState("")
  const [endDate, setEndDate] = useState("")
  const [selectedChannel, setSelectedChannel] = useState<SaleChannel | "all">("all")
  const [activeTab, setActiveTab] = useState<StatusTab>("all")
  const [selectedSaleIds, setSelectedSaleIds] = useState<Set<string>>(new Set())
  const [paymentFilter, setPaymentFilter] = useState<"all" | "cash" | "card" | "credit">("all")
  const [hoveredRow, setHoveredRow] = useState<string | null>(null)

  const { user, loading: authLoading } = useAuth()
  const router = useRouter()
  const { setHeaderButtons } = useAppHeader()
  const { salesRevision } = useOnlineOrders()

  // Date range for filtering sales
  const startDateObj = useMemo(() => startDate ? new Date(startDate) : undefined, [startDate])
  const endDateObj = useMemo(() => endDate ? new Date(endDate) : undefined, [endDate])

  // Fetch all sales with optional date range and channel filter
  const {
    sales: allSales,
    loading: salesLoading,
    loadingMore,
    hasMore,
    refresh,
    loadMore
  } = usePaginatedSales(50)

  useEffect(() => {
    refresh({
      startDate: startDateObj,
      endDate: endDateObj,
      channel: selectedChannel
    })
  }, [refresh, startDateObj, endDateObj, selectedChannel, salesRevision])

  useEffect(() => {
    if (!authLoading && !user) {
      router.push("/login")
    }
  }, [user, authLoading, router])

  // Filter sales
  const filteredSales = useMemo(() => {
    if (!allSales) return []

    return searchSales(allSales, searchText).filter((s) => {

      let matchesTab = true
      if (activeTab === "completed") matchesTab = !s.refunded
      else if (activeTab === "refunded") matchesTab = s.refunded === true
      else if (activeTab === "discounted") matchesTab = (s.discount || 0) > 0
      else if (activeTab === "credit") matchesTab = s.paymentType === "credit"

      let matchesPayment = true
      if (paymentFilter !== "all") matchesPayment = s.paymentType === paymentFilter

      return matchesTab && matchesPayment
    })
  }, [allSales, searchText, activeTab, paymentFilter])

  // Tab counts
  const tabCounts = useMemo(() => {
    if (!allSales) return { all: 0, completed: 0, refunded: 0, discounted: 0, credit: 0 }
    return {
      all: allSales.length,
      completed: allSales.filter(s => !s.refunded).length,
      refunded: allSales.filter(s => s.refunded === true).length,
      discounted: allSales.filter(s => (s.discount || 0) > 0).length,
      credit: allSales.filter(s => s.paymentType === "credit").length,
    }
  }, [allSales])

  const toggleSaleSelection = (saleId: string) => {
    const newSelected = new Set(selectedSaleIds)
    if (newSelected.has(saleId)) {
      newSelected.delete(saleId)
    } else {
      newSelected.add(saleId)
    }
    setSelectedSaleIds(newSelected)
  }

  const toggleAllSales = () => {
    if (selectedSaleIds.size === filteredSales.length) {
      setSelectedSaleIds(new Set())
    } else {
      setSelectedSaleIds(new Set(filteredSales.map(s => s.id)))
    }
  }

  // CSV Export
  const handleExport = useCallback(() => {
    const dataToExport = selectedSaleIds.size > 0
      ? filteredSales.filter(s => selectedSaleIds.has(s.id))
      : filteredSales

    const csvRows = [
      ["Satış ID", "Tarih", "Saat", "Tutar", "Ödeme", "Kanal", "Müşteri", "Ürün Sayısı", "İndirim", "Durum"].join(","),
      ...dataToExport.map(s => {
        const date = toDate(s.timestamp)
        return [
          s.id,
          format(date, "dd.MM.yyyy"),
          format(date, "HH:mm"),
          s.totalAmount.toFixed(2),
          s.paymentType === "cash" ? "Nakit" : s.paymentType === "card" ? "Kart" : "Veresiye",
          s.channel || "pos",
          s.customerName || "-",
          s.items.length,
          (s.discount || 0).toFixed(2),
          s.refunded ? "İade" : "Tamamlandı"
        ].join(",")
      })
    ]

    const blob = new Blob([csvRows.join("\n")], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `satislar_${format(new Date(), "yyyyMMdd_HHmm")}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }, [filteredSales, selectedSaleIds])

  useEffect(() => {
    setHeaderButtons([
      <Button
        key="export-sales"
        variant="outline"
        onClick={handleExport}
        className="hidden md:flex gap-2"
      >
        <Download className="w-4 h-4" />
        Dışa Aktar
      </Button>
    ])

    return () => setHeaderButtons([])
  }, [setHeaderButtons, handleExport])

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
      </div>
    )
  }

  if (!user) return null

  // Helpers
  const getChannelLabel = (s: Sale) => {
    if (!s.channel || s.channel === "pos") return "Mağaza"
    if (s.channel === "trendyol") return "Trendyol"
    if (s.channel === "getir") return "Getir"
    if (s.channel === "yemeksepeti") return "Yemeksepeti"
    return s.channelNote || "Online"
  }

  const getPaymentLabel = (type: string) => {
    if (type === "cash") return "Nakit"
    if (type === "card") return "Kart"
    return "Veresiye"
  }

  const getChannelBadge = (s: Sale) => {
    const label = getChannelLabel(s)
    
    if (!s.channel || s.channel === "pos") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-blue-50 text-blue-700 rounded-full border border-blue-100">
          <Store className="w-3 h-3" />
          {label}
        </span>
      )
    }

    let badgeStyles = "bg-zinc-50 text-zinc-600 border-zinc-200"
    if (s.channel === "getir") badgeStyles = "bg-purple-50 text-purple-700 border-purple-100"
    else if (s.channel === "yemeksepeti") badgeStyles = "bg-pink-50 text-pink-700 border-pink-100"
    else if (s.channel === "trendyol") badgeStyles = "bg-orange-50 text-orange-700 border-orange-100"

    return (
      <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-full border ${badgeStyles}`}>
        <Globe className="w-3 h-3" />
        {label}
      </span>
    )
  }

  const getStatusBadge = (s: Sale) => {
    if (s.refunded) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-red-50 text-red-700 rounded-full border border-red-100">
          İade
        </span>
      )
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-emerald-50 text-emerald-700 rounded-full border border-emerald-100">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
        Başarılı
      </span>
    )
  }

  const tabs: { key: StatusTab; label: string; count: number }[] = [
    { key: "all", label: "Tümü", count: tabCounts.all },
    { key: "completed", label: "Başarılı", count: tabCounts.completed },
    { key: "refunded", label: "İade", count: tabCounts.refunded },
    { key: "discounted", label: "İndirimli", count: tabCounts.discounted },
    { key: "credit", label: "Veresiye", count: tabCounts.credit },
  ]

  return (
    <div className="min-h-screen bg-[#F9FAFB] text-zinc-900 font-sans">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">

        {/* Page Header */}
        <div className="mb-6">
          <h1 className="text-[28px] sm:text-[32px] font-semibold text-zinc-900 tracking-tight leading-tight">
            Satış Yönetimi
          </h1>
        </div>

        {/* Status Tabs */}
        <div className="flex items-center gap-0 border-b border-zinc-200 mb-0 overflow-x-auto">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`relative flex items-center gap-2 px-4 py-3 text-[13px] font-medium whitespace-nowrap transition-colors
                ${activeTab === tab.key ? "text-zinc-900" : "text-zinc-500 hover:text-zinc-700"}`}
            >
              {tab.key === "all" && (
                <span className={`flex items-center justify-center min-w-[28px] h-[22px] px-1.5 text-[12px] font-semibold rounded-md
                  ${activeTab === "all" ? "bg-blue-600 text-white" : "bg-zinc-100 text-zinc-600"}`}>
                  {tab.count}
                </span>
              )}
              {tab.label}
              {tab.key !== "all" && (
                <span className={`text-[12px] font-semibold ${activeTab === tab.key ? "text-zinc-900" : "text-zinc-400"}`}>
                  {tab.count}
                </span>
              )}
              {activeTab === tab.key && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-blue-600 rounded-full" />
              )}
            </button>
          ))}
        </div>

        {/* Table Container */}
        <div className="bg-white border border-zinc-200 border-t-0 rounded-b-xl overflow-hidden shadow-sm">
          {/* Filters Row */}
          <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-zinc-100">
            {/* Search */}
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-400" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Ara..."
                className="h-8 pl-8 pr-3 w-[180px] text-[13px] bg-white border border-zinc-200 rounded-lg text-zinc-700 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all"
              />
            </div>

            {/* Spacer */}
            <div className="flex-1" />

            {/* Date Range */}
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="h-8 px-2.5 text-[13px] bg-white border border-zinc-200 rounded-lg text-zinc-700 hover:border-zinc-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all"
              />
              <span className="text-zinc-300 text-[13px]">—</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="h-8 px-2.5 text-[13px] bg-white border border-zinc-200 rounded-lg text-zinc-700 hover:border-zinc-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all"
              />
            </div>

            {/* Channel Filter */}
            <Select value={selectedChannel} onValueChange={(value) => setSelectedChannel(value as SaleChannel | "all")}>
              <SelectTrigger className="h-8 w-auto min-w-[110px] text-[13px] bg-white border-zinc-200 rounded-lg shadow-none hover:border-zinc-300 focus:ring-blue-500/20 focus:border-blue-400">
                <SelectValue placeholder="Kanal" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm Kanallar</SelectItem>
                <SelectItem value="pos">Mağaza</SelectItem>
                <SelectItem value="trendyol">Trendyol</SelectItem>
                <SelectItem value="getir">Getir</SelectItem>
                <SelectItem value="yemeksepeti">Yemeksepeti</SelectItem>
                <SelectItem value="other">Diğer</SelectItem>
              </SelectContent>
            </Select>

            {/* Payment Filter */}
            <Select value={paymentFilter} onValueChange={(value) => setPaymentFilter(value as any)}>
              <SelectTrigger className="h-8 w-auto min-w-[110px] text-[13px] bg-white border-zinc-200 rounded-lg shadow-none hover:border-zinc-300 focus:ring-blue-500/20 focus:border-blue-400">
                <SelectValue placeholder="Ödeme" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tüm Ödemeler</SelectItem>
                <SelectItem value="cash">Nakit</SelectItem>
                <SelectItem value="card">Kart</SelectItem>
                <SelectItem value="credit">Veresiye</SelectItem>
              </SelectContent>
            </Select>

            {/* Clear Filters */}
            {(searchText || startDate || endDate || selectedChannel !== "all" || paymentFilter !== "all") && (
              <button
                onClick={() => {
                  setSearchText("")
                  setStartDate("")
                  setEndDate("")
                  setSelectedChannel("all")
                  setPaymentFilter("all")
                }}
                className="h-8 px-2.5 text-[13px] text-zinc-500 hover:text-zinc-700 bg-zinc-50 hover:bg-zinc-100 border border-zinc-200 rounded-lg transition-colors flex items-center gap-1.5"
              >
                <X className="w-3 h-3" />
                Temizle
              </button>
            )}
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            {salesLoading ? (
              <div className="flex justify-center py-20">
                <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
              </div>
            ) : filteredSales.length === 0 ? (
              <div className="text-center py-20">
                <p className="text-[14px] text-zinc-500">Satış bulunamadı</p>
              </div>
            ) : (
              <table className="w-full">
                <thead>
                  <tr className="border-b border-zinc-100">
                    <th className="w-[44px] px-4 py-3">
                      <Checkbox
                        checked={selectedSaleIds.size === filteredSales.length && filteredSales.length > 0}
                        onCheckedChange={toggleAllSales}
                        className="rounded"
                      />
                    </th>
                    <th className="text-left px-0 py-3 text-[12px] font-medium text-zinc-500 uppercase tracking-wider">Tutar</th>
                    <th className="text-left px-4 py-3 text-[12px] font-medium text-zinc-500 uppercase tracking-wider hidden sm:table-cell">Kanal</th>
                    <th className="text-left px-4 py-3 text-[12px] font-medium text-zinc-500 uppercase tracking-wider">Tarih</th>
                    <th className="text-left px-4 py-3 text-[12px] font-medium text-zinc-500 uppercase tracking-wider hidden lg:table-cell">Durum</th>
                    <th className="text-left px-4 py-3 text-[12px] font-medium text-zinc-500 uppercase tracking-wider hidden md:table-cell">Müşteri</th>
                    <th className="text-left px-4 py-3 text-[12px] font-medium text-zinc-500 uppercase tracking-wider hidden md:table-cell">Ödeme</th>
                    <th className="text-left px-4 py-3 text-[12px] font-medium text-zinc-500 uppercase tracking-wider hidden lg:table-cell">İndirim</th>
                    <th className="w-[40px] px-4 py-3"></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSales.map((s) => {
                    const saleDate = toDate(s.timestamp)
                    const isSelected = selectedSaleIds.has(s.id)
                    const isHovered = hoveredRow === s.id

                    return (
                      <tr
                        key={s.id}
                        className={`border-b border-zinc-50 transition-colors cursor-pointer group
                          ${isSelected ? "bg-blue-50/50" : isHovered ? "bg-zinc-50/80" : "bg-white"}
                        `}
                        onMouseEnter={() => setHoveredRow(s.id)}
                        onMouseLeave={() => setHoveredRow(null)}
                        onClick={() => router.push(`/refund/${s.id}`)}
                      >
                        <td className="w-[44px] px-4 py-3.5" onClick={(e) => e.stopPropagation()}>
                          <Checkbox
                            checked={isSelected}
                            onCheckedChange={() => toggleSaleSelection(s.id)}
                            className="rounded"
                          />
                        </td>
                        <td className="px-0 py-3.5">
                          <div className="flex items-center gap-3">
                            <span className="text-[14px] font-semibold text-zinc-900 tabular-nums">
                              {formatCurrency(s.totalAmount)}
                            </span>
                            <OnlineSaleMark orderNumber={s.onlineOrderNumber} className="sm:hidden" />
                            <span className="text-[12px] text-zinc-400 font-medium hidden sm:inline">
                              {s.items.length === 1 ? "1 ürün" : `${s.items.length} ürün`}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 hidden sm:table-cell">
                          <div className="flex items-center gap-1.5">
                            {getChannelBadge(s)}
                            <OnlineSaleMark orderNumber={s.onlineOrderNumber} />
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-col">
                            <span className="text-[13px] text-zinc-700">
                              {format(saleDate, "d MMM yyyy", { locale: tr })}
                            </span>
                            <span className="text-[12px] text-zinc-400">
                              {format(saleDate, "HH:mm")}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 hidden lg:table-cell">
                          {getStatusBadge(s)}
                        </td>
                        <td className="px-4 py-3.5 hidden md:table-cell">
                          <span className="text-[13px] text-zinc-600">
                            {s.customerName || "—"}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 hidden md:table-cell">
                          <div className="flex items-center gap-1.5">
                            {s.paymentType === "card" && <CreditCard className="w-3.5 h-3.5 text-zinc-400" />}
                            {s.paymentType === "cash" && <Banknote className="w-3.5 h-3.5 text-zinc-400" />}
                            {s.paymentType === "credit" && <Receipt className="w-3.5 h-3.5 text-zinc-400" />}
                            <span className="text-[13px] text-zinc-600">{getPaymentLabel(s.paymentType)}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 hidden lg:table-cell">
                          <span className="text-[13px] text-zinc-600 tabular-nums">
                            {(s.discount || 0) > 0 ? formatCurrency(s.discount || 0) : "—"}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <ChevronRight className="w-4 h-4 text-zinc-300 group-hover:text-zinc-500 transition-colors" />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* Pagination Footer */}
          {!salesLoading && filteredSales.length > 0 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-zinc-100">
              <span className="text-[13px] text-zinc-500">
                {filteredSales.length} satış gösteriliyor
                {selectedSaleIds.size > 0 && ` · ${selectedSaleIds.size} seçili`}
              </span>
              <div className="flex items-center gap-2">
                {hasMore && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => loadMore({
                      startDate: startDateObj,
                      endDate: endDateObj,
                      channel: selectedChannel
                    })}
                    disabled={loadingMore}
                    className="h-8 text-[13px] font-medium bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-50 rounded-lg shadow-sm"
                  >
                    {loadingMore ? (
                      <>
                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                        Yükleniyor
                      </>
                    ) : (
                      "Daha Fazla"
                    )}
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
