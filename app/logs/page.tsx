"use client"

import { useState, useEffect, useMemo } from "react"
import { useRouter } from "next/navigation"
import { format } from "date-fns"
import { tr } from "date-fns/locale"
import {
  Download,
  Loader2,
  ScrollText,
  Search,
  Filter,
  RefreshCcw
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useAuth } from "@/contexts/auth-context"
import { useLogs } from "@/hooks/use-logs"
import type { LogType } from "@/types"
import { useAppHeader } from "@/contexts/app-header-context"
import { searchLogs } from "@/lib/search"

export default function LogsPage() {
  const router = useRouter()
  const { userProfile } = useAuth()
  const { setHeaderButtons } = useAppHeader()
  const [logTypeFilter, setLogTypeFilter] = useState<LogType | "all">("all")
  const [searchQuery, setSearchQuery] = useState("")
  const [startDate, setStartDate] = useState("")
  const [endDate, setEndDate] = useState("")
  const [refreshKey, setRefreshKey] = useState(0)

  const isAdmin = userProfile?.role === "admin"
  const startDateObj = useMemo(() => startDate ? new Date(startDate) : undefined, [startDate])
  const endDateObj = useMemo(() => endDate ? new Date(endDate) : undefined, [endDate])

  const { logs, loading, error } = useLogs({
    logType: logTypeFilter,
    startDate: startDateObj,
    endDate: endDateObj,
    limitCount: 200,
    realtime: false,
    refreshKey,
  })

  // Filter logs by search query
  const filteredLogs = searchLogs(logs, searchQuery)

  // Export to CSV
  const handleExport = () => {
    const headers = ["Tarih/Saat", "Tip", "Kullanıcı", "Açıklama"]
    const rows = filteredLogs.map((log) => [
      format(log.timestamp instanceof Date ? log.timestamp : log.timestamp.toDate(), "dd/MM/yyyy HH:mm:ss"),
      getLogTypeLabel(log.type),
      log.userId,
      log.description,
    ])

    const csv = [
      headers.join(","),
      ...rows.map((row) => row.map((cell) => `"${cell}"`).join(",")),
    ].join("\n")

    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" })
    const link = document.createElement("a")
    const url = URL.createObjectURL(blob)

    link.setAttribute("href", url)
    link.setAttribute("download", `log-kayitlari_${format(new Date(), "yyyy-MM-dd")}.csv`)
    link.style.visibility = "hidden"
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  // Register header buttons
  useEffect(() => {
    setHeaderButtons([
      <Button
        key="refresh"
        onClick={() => setRefreshKey(prev => prev + 1)}
        variant="outline"
        size="sm"
      >
        <RefreshCcw className="w-4 h-4 md:mr-2" />
        <span className="hidden md:inline">Yenile</span>
      </Button>,
      <Button
        key="export"
        onClick={handleExport}
        size="sm"
        disabled={filteredLogs.length === 0}
      >
        <Download className="w-4 h-4 md:mr-2" />
        <span className="hidden md:inline">CSV İndir</span>
      </Button>
    ])

    return () => setHeaderButtons([])
  }, [setHeaderButtons, filteredLogs.length])

  const getLogTypeLabel = (type: LogType): string => {
    const labels: Record<LogType, string> = {
      stock_adjustment: "Stok Düzeltme",
      cash_difference: "Kasa Farkı",
      split_product: "Ürün Bölme",
      purchase_delete: "Satın Alma Silme",
      purchase_supplier_change: "Alım Tedarikçi Değişimi",
      sale_delete: "Satış Silme",
      supplier_delete: "Tedarikçi Silme",
      customer_delete: "Müşteri Silme",
      expense_delete: "Gider Silme",
      product_delete: "Ürün Silme",
      product_update: "Ürün Güncelleme",
    }
    return labels[type] || type
  }

  const getLogTypeColor = (type: LogType): string => {
    const colors: Record<LogType, string> = {
      stock_adjustment: "bg-blue-500/10 text-blue-700 border-blue-500/30",
      cash_difference: "bg-red-500/10 text-red-700 border-red-500/30",
      split_product: "bg-green-500/10 text-green-700 border-green-500/30",
      purchase_delete: "bg-orange-500/10 text-orange-700 border-orange-500/30",
      purchase_supplier_change: "bg-amber-500/10 text-amber-700 border-amber-500/30",
      sale_delete: "bg-red-500/10 text-red-700 border-red-500/30",
      supplier_delete: "bg-purple-500/10 text-purple-700 border-purple-500/30",
      customer_delete: "bg-pink-500/10 text-pink-700 border-pink-500/30",
      expense_delete: "bg-yellow-500/10 text-yellow-700 border-yellow-500/30",
      product_delete: "bg-zinc-500/10 text-zinc-700 border-zinc-500/30",
      product_update: "bg-cyan-500/10 text-cyan-700 border-cyan-500/30",
    }
    return colors[type] || "bg-gray-500/10 text-gray-700 border-gray-500/30"
  }

  // Admin check
  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <Card className="p-8 text-center">
          <p className="text-lg font-semibold text-foreground mb-2">Erişim Engellendi</p>
          <p className="text-muted-foreground mb-4">
            Log kayıtları sadece admin kullanıcıları için erişilebilir
          </p>
          <Button onClick={() => router.push("/")}>Ana Sayfaya Dön</Button>
        </Card>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background p-6 lg:p-8">
      <div className="w-full">
        {/* Filters */}
        <Card className="p-6 mb-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {/* Log Type Filter */}
            <div>
              <Label htmlFor="log-type" className="mb-2 flex items-center gap-2">
                <Filter className="w-4 h-4" />
                Log Tipi
              </Label>
              <Select
                value={logTypeFilter}
                onValueChange={(value) => setLogTypeFilter(value as LogType | "all")}
              >
                <SelectTrigger id="log-type" className="bg-background border-border">
                  <SelectValue placeholder="Tümü" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tümü</SelectItem>
                  <SelectItem value="stock_adjustment">Stok Düzeltme</SelectItem>
                  <SelectItem value="cash_difference">Kasa Farkı</SelectItem>
                  <SelectItem value="split_product">Ürün Bölme</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Start Date */}
            <div>
              <Label htmlFor="start-date" className="mb-2">Başlangıç Tarihi</Label>
              <Input
                id="start-date"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1 bg-background border-border"
              />
            </div>

            {/* End Date */}
            <div>
              <Label htmlFor="end-date" className="mb-2">Bitiş Tarihi</Label>
              <Input
                id="end-date"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1 bg-background border-border"
              />
            </div>

            {/* Search */}
            <div>
              <Label htmlFor="search" className="mb-2 flex items-center gap-2">
                <Search className="w-4 h-4" />
                Açıklama Ara
              </Label>
              <Input
                id="search"
                type="text"
                placeholder="Açıklama..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="bg-background border-border"
              />
            </div>
          </div>
        </Card>

        {/* Loading State */}
        {loading && (
          <Card className="p-8 text-center">
            <Loader2 className="w-8 h-8 animate-spin mx-auto mb-3 text-primary" />
            <p className="text-muted-foreground">Loglar yükleniyor...</p>
          </Card>
        )}

        {/* Error State */}
        {error && (
          <Card className="p-6 border-red-500/30 bg-red-500/10">
            <p className="text-red-600 font-semibold">{error}</p>
          </Card>
        )}

        {/* Log Table */}
        {!loading && !error && (
          <Card className="p-6">
            {filteredLogs.length === 0 ? (
              <div className="text-center py-12">
                <ScrollText className="w-12 h-12 mx-auto mb-3 text-muted-foreground" />
                <p className="text-muted-foreground">
                  {searchQuery || logTypeFilter !== "all" || startDate || endDate
                    ? "Filtreye uygun log kaydı bulunamadı"
                    : "Henüz log kaydı bulunmuyor"}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Tarih/Saat</TableHead>
                      <TableHead>Tip</TableHead>
                      <TableHead>Açıklama</TableHead>
                      <TableHead>Kullanıcı ID</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredLogs.map((log) => {
                      const timestamp = log.timestamp instanceof Date
                        ? log.timestamp
                        : log.timestamp.toDate()

                      return (
                        <TableRow key={log.id}>
                          <TableCell className="font-medium whitespace-nowrap">
                            {format(timestamp, "dd MMM yyyy, HH:mm:ss", { locale: tr })}
                          </TableCell>
                          <TableCell>
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${getLogTypeColor(
                                log.type
                              )}`}
                            >
                              {getLogTypeLabel(log.type)}
                            </span>
                          </TableCell>
                          <TableCell className="max-w-md">
                            <p className="text-sm">{log.description}</p>
                            {Object.keys(log.metadata).length > 0 && (
                              <details className="mt-1">
                                <summary className="text-xs text-muted-foreground cursor-pointer hover:text-foreground">
                                  Detaylar
                                </summary>
                                <pre className="text-xs mt-1 p-2 bg-muted rounded">
                                  {JSON.stringify(log.metadata, null, 2)}
                                </pre>
                              </details>
                            )}
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground font-mono">
                            {log.userId.substring(0, 8)}...
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>

                {/* Summary */}
                <div className="mt-4 pt-4 border-t border-border text-sm text-muted-foreground">
                  Toplam {filteredLogs.length} log kaydı gösteriliyor
                </div>
              </div>
            )}
          </Card>
        )}
      </div>
    </div>
  )
}
