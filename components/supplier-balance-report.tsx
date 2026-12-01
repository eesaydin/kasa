"use client"

import { useState, useMemo } from "react"
import { format } from "date-fns"
import { tr } from "date-fns/locale"
import { Download, Loader2, Truck, Calendar, CreditCard, Wallet, Receipt } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ResponsiveTable } from "@/components/ui/responsive-table"
import { useSupplierBalanceReport, useSupplierPaymentsReport } from "@/hooks/use-reports"
import { generateSupplierBalancePDF, generateSupplierPaymentsPDF } from "@/lib/utils/supplier-balance-pdf"
import { formatCurrency } from "@/lib/utils/number-format"
export function SupplierBalanceReport() {
  const [activeTab, setActiveTab] = useState("balances")
  const [startDate, setStartDate] = useState(() => {
    const date = new Date()
    date.setDate(1)
    return format(date, "yyyy-MM-dd")
  })
  const [endDate, setEndDate] = useState(() => format(new Date(), "yyyy-MM-dd"))

  const startDateObj = useMemo(() => new Date(startDate), [startDate])
  const endDateObj = useMemo(() => new Date(endDate), [endDate])

  const { data: balanceData, loading: balanceLoading, error: balanceError } = useSupplierBalanceReport()
  const { data: paymentsData, totalPayments, loading: paymentsLoading, error: paymentsError } = useSupplierPaymentsReport(startDateObj, endDateObj)

  const handleBalancePDFExport = () => {
    if (!balanceData || balanceData.length === 0) return
    generateSupplierBalancePDF(balanceData as any)
  }

  const handlePaymentsPDFExport = () => {
    if (!paymentsData || paymentsData.length === 0) return
    generateSupplierPaymentsPDF(paymentsData as any, startDateObj, endDateObj)
  }

  const totalBalance = balanceData.reduce((sum, supplier) => sum + supplier.totalBalance, 0)

  return (
    <div className="space-y-6">
      <Tabs defaultValue="balances" value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid w-full grid-cols-2 lg:w-[400px]">
          <TabsTrigger value="balances">Borç Durumu</TabsTrigger>
          <TabsTrigger value="payments">Ödeme Geçmişi</TabsTrigger>
        </TabsList>

        <TabsContent value="balances" className="space-y-6 mt-6">
          {balanceLoading && (
            <Card className="p-8 text-center">
              <Loader2 className="w-8 h-8 animate-spin mx-auto mb-3 text-primary" />
              <p className="text-muted-foreground">Rapor yükleniyor...</p>
            </Card>
          )}

          {balanceError && (
            <Card className="p-6 border-red-500/30 bg-red-500/10">
              <p className="text-red-600 font-semibold">{balanceError}</p>
            </Card>
          )}

          {balanceData && !balanceLoading && (
            <>
              {balanceData.length === 0 ? (
                <Card className="p-8 text-center">
                  <Truck className="w-12 h-12 mx-auto mb-3 text-muted-foreground" />
                  <p className="text-muted-foreground">Borçlu tedarikçi bulunamadı</p>
                </Card>
              ) : (
                <>
                  <Card className="p-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <Truck className="w-8 h-8 text-muted-foreground" />
                        <div>
                          <p className="text-sm text-muted-foreground">Toplam Tedarikçi Borcu</p>
                          <p className="text-2xl font-bold text-red-600">{formatCurrency(totalBalance)}</p>
                          <p className="text-sm text-muted-foreground">{balanceData.length} tedarikçiye ödenecek</p>
                        </div>
                      </div>
                      <Button onClick={handleBalancePDFExport} size="sm">
                        <Download className="h-4 w-4 mr-2" />
                        PDF İndir
                      </Button>
                    </div>
                  </Card>

                  <Card className="p-3 sm:p-6">
                    <ResponsiveTable
                      columns={[
                        { key: "index", label: "#", render: (item) => item.index },
                        { key: "name", label: "Tedarikçi Adı", render: (item) => <span className="font-semibold">{item.name}</span> },
                        { key: "phone", label: "Telefon", render: (item) => <span className="text-muted-foreground">{item.phone}</span> },
                        { key: "email", label: "E-posta", hideOnMobile: true, render: (item) => <span className="text-muted-foreground">{item.email || "-"}</span> },
                        {
                          key: "totalBalance",
                          label: "Borç Bakiyesi",
                          render: (item) => (
                            <span className="font-bold text-red-600">
                              {formatCurrency(item.totalBalance)}
                            </span>
                          )
                        },
                      ]}
                      data={balanceData.map((supplier, index) => ({
                        ...supplier,
                        index: index + 1,
                      }))}
                      itemKey={(item) => item.id}
                      emptyMessage="Borçlu tedarikçi bulunamadı"
                    />
                  </Card>
                </>
              )}
            </>
          )}
        </TabsContent>

        <TabsContent value="payments" className="space-y-6 mt-6">
          <Card className="p-4 sm:p-6">
            <h3 className="text-sm sm:text-lg font-semibold text-foreground mb-3 sm:mb-4 flex items-center gap-1.5 sm:gap-2">
              <Calendar className="w-4 h-4 sm:w-5 sm:h-5" />
              Tarih Aralığı
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
              <div>
                <Label htmlFor="start-date" className="text-xs sm:text-sm">Başlangıç</Label>
                <Input
                  id="start-date"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="mt-1 h-10"
                />
              </div>
              <div>
                <Label htmlFor="end-date" className="text-xs sm:text-sm">Bitiş</Label>
                <Input
                  id="end-date"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="mt-1 h-10"
                />
              </div>
            </div>
          </Card>

          {paymentsLoading && (
            <Card className="p-8 text-center">
              <Loader2 className="w-8 h-8 animate-spin mx-auto mb-3 text-primary" />
              <p className="text-muted-foreground">Ödemeler yükleniyor...</p>
            </Card>
          )}

          {paymentsError && (
            <Card className="p-6 border-red-500/30 bg-red-500/10">
              <p className="text-red-600 font-semibold">{paymentsError}</p>
            </Card>
          )}

          {paymentsData && !paymentsLoading && (
            <>
              <Card className="p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Wallet className="w-8 h-8 text-muted-foreground" />
                    <div>
                      <p className="text-sm text-muted-foreground">Toplam Yapılan Ödeme</p>
                      <p className="text-2xl font-bold text-green-600">{formatCurrency(totalPayments)}</p>
                      <p className="text-sm text-muted-foreground">{paymentsData.length} işlem bulundu</p>
                    </div>
                  </div>
                  <Button onClick={handlePaymentsPDFExport} size="sm">
                    <Download className="h-4 w-4 mr-2" />
                    PDF İndir
                  </Button>
                </div>
              </Card>

              <Card className="p-3 sm:p-6">
                <ResponsiveTable
                  columns={[
                    {
                      key: "date",
                      label: "Tarih",
                      render: (item) => (
                        <span className="text-foreground">
                          {format(item.timestamp as Date, "d MMMM yyyy", { locale: tr })}
                        </span>
                      )
                    },
                    {
                      key: "supplier",
                      label: "Tedarikçi",
                      render: (item) => <span className="font-semibold">{item.supplierName}</span>
                    },
                    {
                      key: "description",
                      label: "Açıklama",
                      hideOnMobile: true,
                      render: (item) => <span className="text-muted-foreground text-sm">{item.description || "-"}</span>
                    },
                    {
                      key: "method",
                      label: "Yöntem",
                      hideOnMobile: true,
                      render: (item) => {
                        const methodMap = {
                          eft: "EFT / Havale",
                          cash: "Nakit",
                          check: "Çek"
                        }
                        return (
                          <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                            {item.paymentMethod === 'cash' ? <Wallet className="w-3.5 h-3.5" /> :
                              item.paymentMethod === 'check' ? <Receipt className="w-3.5 h-3.5" /> :
                                <CreditCard className="w-3.5 h-3.5" />}
                            {methodMap[item.paymentMethod as keyof typeof methodMap] || item.paymentMethod}
                          </div>
                        )
                      }
                    },
                    {
                      key: "amount",
                      label: "Tutar",
                      render: (item) => (
                        <span className="font-bold text-green-600">
                          {formatCurrency(item.amount)}
                        </span>
                      )
                    },
                  ]}
                  data={paymentsData}
                  itemKey={(item) => item.id}
                  emptyMessage="Bu tarih aralığında ödeme bulunamadı"
                />
              </Card>
            </>
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}
