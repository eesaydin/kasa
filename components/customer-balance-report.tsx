"use client"

import { Download, Loader2, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { ResponsiveTable } from "@/components/ui/responsive-table"
import { useCustomerBalanceReport } from "@/hooks/use-reports"
import { generateCustomerBalancePDF } from "@/lib/utils/customer-balance-pdf"
import { formatCurrency } from "@/lib/utils/number-format"
export function CustomerBalanceReport() {
  const { data, loading, error } = useCustomerBalanceReport()

  const handlePDFExport = () => {
    if (!data || data.length === 0) return
    generateCustomerBalancePDF(data)
  }

  const totalBalance = data.reduce((sum, customer) => sum + customer.totalBalance, 0)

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
              <Users className="w-12 h-12 mx-auto mb-3 text-muted-foreground" />
              <p className="text-muted-foreground">Borçlu müşteri bulunamadı</p>
            </Card>
          ) : (
            <>
              {/* Summary */}
              <Card className="p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Users className="w-8 h-8 text-muted-foreground" />
                    <div>
                      <p className="text-sm text-muted-foreground">Toplam Müşteri Alacağı</p>
                      <p className="text-2xl font-bold text-foreground">{formatCurrency(totalBalance)}</p>
                      <p className="text-sm text-muted-foreground">{data.length} müşteriden tahsil edilecek</p>
                    </div>
                  </div>
                  <Button onClick={handlePDFExport} size="sm">
                    <Download className="h-4 w-4 mr-2" />
                    PDF İndir
                  </Button>
                </div>
              </Card>

              {/* Table */}
              <Card className="p-3 sm:p-6">
                <ResponsiveTable
                  columns={[
                    { key: "index", label: "#", render: (item) => item.index },
                    { key: "name", label: "Müşteri Adı", render: (item) => <span className="font-semibold">{item.name}</span> },
                    { key: "phone", label: "Telefon", render: (item) => <span className="text-muted-foreground">{item.phone}</span> },
                    {
                      key: "totalBalance",
                      label: "Borç Bakiyesi",
                      render: (item) => (
                        <span className="font-bold text-orange-600">
                          {formatCurrency(item.totalBalance)}
                        </span>
                      )
                    },
                  ]}
                  data={data.map((customer, index) => ({
                    ...customer,
                    index: index + 1,
                  }))}
                  itemKey={(item) => item.id}
                  emptyMessage="Borçlu müşteri bulunamadı"
                />
              </Card>

            </>
          )}
        </>
      )}
    </div>
  )
}
