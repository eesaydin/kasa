"use client"

import { useState, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { ArrowLeft, FileText, TrendingUp, Users, Package, PieChart, Truck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { useAuth } from "@/contexts/auth-context"
import { FinancialReport } from "@/components/financial-report"
import { BestSellersReport } from "@/components/best-sellers-report"
import { CustomerBalanceReport } from "@/components/customer-balance-report"
import { SupplierBalanceReport } from "@/components/supplier-balance-report"
import { StockValueReport } from "@/components/stock-value-report"
import { NetCashFlowReport } from "@/components/net-cash-flow-report"

type ReportType = "financial" | "net-cash-flow" | "top-products" | "customer-balance" | "supplier-balance" | "stock-value" | null

export function ReportsContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { userProfile } = useAuth()
  const [selectedReport, setSelectedReport] = useState<ReportType>(null)

  const isAdmin = userProfile?.role === "admin"

  // URL'den gelen type parametresini oku
  useEffect(() => {
    const type = searchParams.get('type') as ReportType
    if (type && ["financial", "net-cash-flow", "top-products", "customer-balance", "supplier-balance", "stock-value"].includes(type)) {
      setSelectedReport(type)
    }
  }, [searchParams])

  // Admin değilse erişim engelle
  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <Card className="p-8 text-center">
          <p className="text-lg font-semibold text-foreground mb-2">Erişim Engellendi</p>
          <p className="text-muted-foreground mb-4">
            Raporlama sistemi sadece admin kullanıcıları için erişilebilir
          </p>
          <Button onClick={() => router.push("/")}>Ana Sayfaya Dön</Button>
        </Card>
      </div>
    )
  }

  const reports = [
    {
      id: "financial" as ReportType,
      title: "Finansal Raporlar",
      description: "Kapsamlı satış, maliyet ve karlılık analizi",
      icon: PieChart,
      color: "text-blue-500",
      bgColor: "bg-blue-50",
      borderColor: "border-blue-200",
    },
    {
      id: "net-cash-flow" as ReportType,
      title: "Net Para Akışı",
      description: "Tüm giriş ve çıkışların detaylı nakit akış analizi",
      icon: TrendingUp,
      color: "text-emerald-500",
      bgColor: "bg-emerald-50",
      borderColor: "border-emerald-200",
    },
    {
      id: "top-products" as ReportType,
      title: "En Çok Satan Ürünler",
      description: "Satış adedi ve ciro bazında sıralama",
      icon: Package,
      color: "text-purple-500",
      bgColor: "bg-purple-50",
      borderColor: "border-purple-200",
    },
    {
      id: "customer-balance" as ReportType,
      title: "Müşteri Bakiye Raporu",
      description: "Borçlu müşteriler ve alacak toplamları",
      icon: Users,
      color: "text-orange-500",
      bgColor: "bg-orange-50",
      borderColor: "border-orange-200",
    },
    {
      id: "supplier-balance" as ReportType,
      title: "Tedarikçi Bakiye Raporu",
      description: "Borçlu tedarikçiler ve ödeme toplamları",
      icon: Truck,
      color: "text-indigo-500",
      bgColor: "bg-indigo-50",
      borderColor: "border-indigo-200",
    },
    {
      id: "stock-value" as ReportType,
      title: "Stok Değer Raporu",
      description: "Mevcut stok ve toplam değer analizi",
      icon: Package,
      color: "text-teal-500",
      bgColor: "bg-teal-50",
      borderColor: "border-teal-200",
    },
  ]

  // Render selected report component
  const renderReport = () => {
    switch (selectedReport) {
      case "financial":
        return <FinancialReport onBack={() => setSelectedReport(null)} />
      case "net-cash-flow":
        return <NetCashFlowReport />
      case "top-products":
        return <BestSellersReport />
      case "customer-balance":
        return <CustomerBalanceReport />
      case "supplier-balance":
        return <SupplierBalanceReport />
      case "stock-value":
        return <StockValueReport />
      default:
        return null
    }
  }

  return (
    <div className="min-h-screen bg-background p-4 sm:p-6 lg:p-8">
      <div className="w-full">
        {/* Header */}
        {selectedReport && (
          <div className="mb-4 sm:mb-6">
            <Button
              onClick={() => setSelectedReport(null)}
              variant="outline"
              size="sm"
              className="border-border h-9 sm:h-10"
            >
              <ArrowLeft className="w-4 h-4 mr-1.5 sm:mr-2" />
              <span className="text-xs sm:text-sm">Raporlara Dön</span>
            </Button>
          </div>
        )}

        {/* Show report cards or selected report */}
        {!selectedReport ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 lg:gap-6">
            {reports.map((report) => {
              const Icon = report.icon
              return (
                <Card
                  key={report.id}
                  className={`p-3 sm:p-4 lg:p-6 bg-card border ${report.borderColor} cursor-pointer hover:shadow-md hover:border-primary/30 transition-all touch-manipulation`}
                  onClick={() => setSelectedReport(report.id)}
                >
                  <div className="flex items-start gap-3 sm:gap-4">
                    <div className="p-2 sm:p-3 rounded-lg bg-muted flex-shrink-0">
                      <Icon className={`w-5 h-5 sm:w-6 sm:h-6 ${report.color}`} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="text-sm sm:text-base lg:text-lg font-bold text-foreground mb-0.5 sm:mb-1">{report.title}</h3>
                      <p className="text-xs sm:text-sm text-muted-foreground mb-2 sm:mb-4 line-clamp-2">{report.description}</p>
                      <Button variant="outline" size="sm" className="w-full sm:w-auto h-10 sm:h-9 text-xs sm:text-sm touch-manipulation">
                        <FileText className="w-3.5 h-3.5 sm:w-4 sm:h-4 mr-1.5 sm:mr-2" />
                        <span className="hidden sm:inline">Raporu Görüntüle</span>
                        <span className="sm:hidden">Görüntüle</span>
                      </Button>
                    </div>
                  </div>
                </Card>
              )
            })}
          </div>
        ) : (
          <div>{renderReport()}</div>
        )}
      </div>
    </div>
  )
}
