"use client"

import { useState, useMemo, useEffect } from "react"
import { useRouter } from "next/navigation"
import { format } from "date-fns"
import { tr } from "date-fns/locale"
import { useAppHeader } from "@/contexts/app-header-context"
import { Plus, Pencil, Trash2, Loader2, Wallet, Search, ArrowUpCircle, ArrowDownCircle, Calendar, Receipt, CreditCard, PieChart, ChevronDown, ChevronUp, BarChart3, TrendingUp, TrendingDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ResponsiveTable } from "@/components/ui/responsive-table"
import { useExpenses, useExpenseActions } from "@/hooks/use-expenses"
import { useSupplierPaymentsReport } from "@/hooks/use-reports"
import { useAuth } from "@/contexts/auth-context"
import { useToast } from "@/hooks/use-toast"
import { Expense, ExpenseCategory, PaymentSource } from "@/types"
import { AddExpenseModal } from "@/components/add-expense-modal"
import { formatCurrency } from "@/lib/utils/number-format"
import { cn } from "@/lib/utils"
import { searchExpenses } from "@/lib/search"

export default function ExpensesPage() {
  const [activeTab, setActiveTab] = useState("income")
  const [showAddModal, setShowAddModal] = useState(false)
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null)

  // Stats visibility state
  const [showStats, setShowStats] = useState(false)

  // Filters
  const [searchTerm, setSearchTerm] = useState("")
  const [startDate, setStartDate] = useState(() => {
    const date = new Date()
    date.setDate(1) // First day of current month
    return format(date, "yyyy-MM-dd")
  })
  const [endDate, setEndDate] = useState(() => format(new Date(), "yyyy-MM-dd"))

  // Expense Filters
  const [typeFilter, setTypeFilter] = useState<string>("all")
  const [categoryFilter, setCategoryFilter] = useState<string>("all")
  const [paymentSourceFilter, setPaymentSourceFilter] = useState<string>("all")

  const { user, loading: authLoading } = useAuth()
  const { toast } = useToast()
  const router = useRouter()
  const { setHeaderButtons } = useAppHeader()

  // Memoize date objects
  const startDateObj = useMemo(() => new Date(startDate), [startDate])
  const endDateObj = useMemo(() => new Date(endDate), [endDate])

  // Hooks
  const { expenses, loading: expensesLoading } = useExpenses(startDateObj, endDateObj)
  const { data: supplierPayments, totalPayments: totalSupplierPayments, loading: paymentsLoading } = useSupplierPaymentsReport(startDateObj, endDateObj)
  const { deleteExpense, isProcessing } = useExpenseActions()

  // Helper functions
  const getCategoryLabel = (category: ExpenseCategory) => {
    const labels: Record<ExpenseCategory, string> = {
      rent: "Kira",
      salary: "Maaş",
      electricity: "Elektrik",
      water: "Su",
      internet: "İnternet",
      tax: "Vergi",
      stationery: "Kırtasiye",
      bag: "Poşet",
      advertising: "Reklam",
      fixture: "Demirbaş",
      cleaning: "Temizlik",
      other: "Diğer Gider",
      service: "Hizmet Geliri",
      product_sale: "Ürün Satışı",
      consulting: "Danışmanlık",
      photocopy: "Fotokopi",
      other_income: "Diğer Gelir"
    }
    return labels[category] || category
  }

  const getPaymentSourceLabel = (source: PaymentSource) => {
    return source === "cash" ? "Kasa" : "Banka"
  }

  // Process Expenses Data
  const filteredExpenses = useMemo(() => {
    let result = expenses

    result = searchExpenses(result, searchTerm, {
      getCategoryLabel,
      getPaymentSourceLabel,
    })

    if (typeFilter !== "all") {
      result = result.filter(expense => (expense.type || "expense") === typeFilter)
    }

    if (categoryFilter !== "all") {
      result = result.filter(expense => expense.category === categoryFilter)
    }

    if (paymentSourceFilter !== "all") {
      result = result.filter(expense => expense.paymentSource === paymentSourceFilter)
    }

    return result
  }, [expenses, searchTerm, typeFilter, categoryFilter, paymentSourceFilter])

  // Calculate Expense Stats
  const expenseStats = useMemo(() => {
    let totalIncome = 0
    let totalExpense = 0

    filteredExpenses.forEach(expense => {
      const type = expense.type || "expense"
      if (type === "income") {
        totalIncome += expense.amount
      } else {
        totalExpense += expense.amount
      }
    })

    return { totalIncome, totalExpense, net: totalIncome - totalExpense }
  }, [filteredExpenses])

  // Group by Category Stats Helper
  const getGroupedStats = (items: Expense[]) => {
    const stats: Record<string, { amount: number; count: number, label: string }> = {}

    items.forEach(item => {
      const cat = item.category
      if (!stats[cat]) {
        stats[cat] = {
          amount: 0,
          count: 0,
          label: getCategoryLabel(cat)
        }
      }
      stats[cat].amount += item.amount
      stats[cat].count += 1
    })

    return Object.entries(stats).map(([_, val]) => val).sort((a, b) => b.amount - a.amount)
  }

  // Group Supplier Payments Stats Helper
  const getSupplierPaymentStats = (items: any[]) => {
    const stats: Record<string, { amount: number; count: number, label: string }> = {}

    items.forEach(item => {
      const supplierName = item.supplierName || "Bilinmiyor"
      if (!stats[supplierName]) {
        stats[supplierName] = {
          amount: 0,
          count: 0,
          label: supplierName
        }
      }
      stats[supplierName].amount += item.amount
      stats[supplierName].count += 1
    })

    return Object.entries(stats).map(([_, val]) => val).sort((a, b) => b.amount - a.amount)
  }

  const incomeExpenses = useMemo(() => filteredExpenses.filter(e => e.type === 'income'), [filteredExpenses])
  const expenseExpenses = useMemo(() => filteredExpenses.filter(e => (e.type || 'expense') === 'expense'), [filteredExpenses])

  const incomeCategoryStats = useMemo(() => getGroupedStats(incomeExpenses), [incomeExpenses])
  const expenseCategoryStats = useMemo(() => getGroupedStats(expenseExpenses), [expenseExpenses])
  const supplierPaymentStats = useMemo(() => getSupplierPaymentStats(supplierPayments), [supplierPayments])

  // Combined Stats (Expenses + Supplier Payments)
  const totalMoneyOut = expenseStats.totalExpense + totalSupplierPayments
  const netCashFlow = expenseStats.totalIncome - totalMoneyOut

  // Action handlers
  const handleAddNew = () => {
    setEditingExpense(null)
    setShowAddModal(true)
  }

  const handleEdit = (expense: Expense) => {
    setEditingExpense(expense)
    setShowAddModal(true)
  }

  const handleDelete = async (expense: Expense) => {
    const confirmed = window.confirm(
      `"${expense.description}" işlemini silmek istediğinizden emin misiniz?`
    )

    if (!confirmed) return

    try {
      await deleteExpense(expense.id, user!.uid)
      toast({
        title: "Başarılı",
        description: "İşlem silindi",
      })
    } catch (error: any) {
      toast({
        title: "Hata",
        description: error.message || "İşlem silinemedi",
        variant: "destructive",
      })
    }
  }

  // Auth check
  useEffect(() => {
    if (!authLoading && !user) {
      router.push("/login")
    }
  }, [user, authLoading, router])

  // Header buttons
  useEffect(() => {
    setHeaderButtons([
      <Button key="add-expense" onClick={handleAddNew}>
        <Plus className="mr-2 h-4 w-4" />
        Yeni Ekle
      </Button>
    ])
    return () => setHeaderButtons([])
  }, [setHeaderButtons])

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  if (!user) return null

  return (
    <div className="min-h-screen bg-background p-6 lg:p-8 space-y-6">
      {/* Top Stats Cards - Global View */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="p-6">
          <div className="flex flex-col">
            <p className="text-sm text-muted-foreground mb-1">Toplam Gelir</p>
            <div className="flex items-center justify-between">
              <p className="text-2xl font-bold text-green-600">
                {formatCurrency(expenseStats.totalIncome)}
              </p>
              <ArrowUpCircle className="w-8 h-8 text-green-100 text-green-600" />
            </div>
          </div>
        </Card>

        <Card className="p-6">
          <div className="flex flex-col">
            <p className="text-sm text-muted-foreground mb-1">Genel Giderler</p>
            <div className="flex items-center justify-between">
              <p className="text-2xl font-bold text-red-600">
                {formatCurrency(expenseStats.totalExpense)}
              </p>
              <ArrowDownCircle className="w-8 h-8 text-red-600" />
            </div>
          </div>
        </Card>

        <Card className="p-6">
          <div className="flex flex-col">
            <p className="text-sm text-muted-foreground mb-1">Tedarikçi Ödemeleri</p>
            <div className="flex items-center justify-between">
              <p className="text-2xl font-bold text-orange-600">
                {formatCurrency(totalSupplierPayments)}
              </p>
              <TruckIcon className="w-8 h-8 text-orange-600" />
            </div>
          </div>
        </Card>

        <Card className="p-6 bg-primary/5 border-primary/20">
          <div className="flex flex-col">
            <p className="text-sm text-primary mb-1 font-medium">Net Nakit Akışı</p>
            <div className="flex items-center justify-between">
              <p className={`text-2xl font-bold ${netCashFlow >= 0 ? "text-primary" : "text-red-600"}`}>
                {formatCurrency(netCashFlow)}
              </p>
              <Wallet className="w-8 h-8 text-primary" />
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              (Gelir - Gider - Ödemeler)
            </p>
          </div>
        </Card>
      </div>

      {/* Date Filter - Global */}
      <Card className="p-6">
        <h3 className="text-lg font-semibold text-foreground mb-4 flex items-center gap-2">
          <Calendar className="w-5 h-5" />
          Tarih Aralığı
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <Label htmlFor="start-date">Başlangıç Tarihi</Label>
            <Input
              id="start-date"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="end-date">Bitiş Tarihi</Label>
            <Input
              id="end-date"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="mt-1"
            />
          </div>
        </div>
      </Card>

      <Tabs defaultValue="income" value={activeTab} onValueChange={setActiveTab} className="w-full">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between mb-6 gap-4">
          <TabsList className="grid w-full lg:w-[500px] grid-cols-3 mb-0">
            <TabsTrigger value="income">Gelirler</TabsTrigger>
            <TabsTrigger value="expenses">Giderler</TabsTrigger>
            <TabsTrigger value="payments">Tedarikçi Ödemeleri</TabsTrigger>
          </TabsList>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowStats(!showStats)}
            className="text-muted-foreground hover:text-foreground shrink-0"
          >
            <PieChart className="w-4 h-4 mr-2" />
            {showStats ? "Özeti Gizle" : "Özet Raporu"}
            {showStats ? <ChevronUp className="w-4 h-4 ml-2" /> : <ChevronDown className="w-4 h-4 ml-2" />}
          </Button>
        </div>

        {/* Gelirler Tab */}
        <TabsContent value="income" className="space-y-6">



          {showStats && incomeCategoryStats.length > 0 && (
            <div className="animate-in slide-in-from-top-4 duration-300">
              <StatsPanel
                items={incomeCategoryStats}
                total={expenseStats.totalIncome}
                type="income"
              />
            </div>
          )}

          <Card className="p-6">
            {/* Income Filters */}
            <div className="mb-6 grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="col-span-1 md:col-span-1">
                <Label>Ara</Label>
                <div className="relative mt-1">
                  <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Açıklama ara..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-8"
                  />
                </div>
              </div>
              <div>
                <Label>Kategori</Label>
                <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Tümü</SelectItem>
                    <SelectItem value="product_sale">Ürün Satışı</SelectItem>
                    <SelectItem value="service">Hizmet Geliri</SelectItem>
                    <SelectItem value="consulting">Danışmanlık</SelectItem>
                    <SelectItem value="photocopy">Fotokopi</SelectItem>
                    <SelectItem value="other_income">Diğer Gelir</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Kaynak</Label>
                <Select value={paymentSourceFilter} onValueChange={setPaymentSourceFilter}>
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Tümü</SelectItem>
                    <SelectItem value="cash">Kasa</SelectItem>
                    <SelectItem value="bank">Banka</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Income Table */}
            {expensesLoading ? (
              <div className="flex justify-center p-8">
                <Loader2 className="w-8 h-8 animate-spin" />
              </div>
            ) : (
              <ResponsiveTable
                columns={[
                  {
                    key: "icon",
                    label: "",
                    render: () => <ArrowUpCircle className="w-5 h-5 text-green-600" />
                  },
                  {
                    key: "date",
                    label: "Tarih",
                    render: (item) => {
                      const date = (item.timestamp as any)?.toDate ? (item.timestamp as any).toDate() : item.timestamp
                      return (
                        <span>
                          {format(date as Date, "d MMM yyyy", { locale: tr })}
                        </span>
                      )
                    }
                  },
                  {
                    key: "category",
                    label: "Kategori",
                    render: (item) => <span className="font-medium">{getCategoryLabel(item.category)}</span>
                  },
                  {
                    key: "description",
                    label: "Açıklama",
                    hideOnMobile: true,
                    render: (item) => <span className="text-muted-foreground">{item.description}</span>
                  },
                  {
                    key: "source",
                    label: "Kaynak",
                    hideOnMobile: true,
                    render: (item) => getPaymentSourceLabel(item.paymentSource)
                  },
                  {
                    key: "amount",
                    label: "Tutar",
                    render: (item) => (
                      <span className="font-bold text-green-600">
                        +{formatCurrency(item.amount)}
                      </span>
                    )
                  },
                  {
                    key: "actions",
                    label: "",
                    render: (item) => (
                      <div className="flex justify-end gap-2">
                        <Button size="icon" variant="ghost" onClick={() => handleEdit(item)}>
                          <Pencil className="w-4 h-4" />
                        </Button>
                        <Button size="icon" variant="ghost" className="text-destructive" onClick={() => handleDelete(item)}>
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    )
                  }
                ]}
                data={incomeExpenses}
                itemKey={(item) => item.id}
                emptyMessage="Gelir kaydı bulunamadı"
              />
            )}
          </Card>
        </TabsContent>

        {/* Giderler Tab */}
        <TabsContent value="expenses" className="space-y-6">



          {showStats && expenseCategoryStats.length > 0 && (
            <div className="animate-in slide-in-from-top-4 duration-300">
              <StatsPanel
                items={expenseCategoryStats}
                total={expenseStats.totalExpense}
                type="expense"
              />
            </div>
          )}

          <Card className="p-6">
            {/* Expense Filters */}
            <div className="mb-6 grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="col-span-1 md:col-span-1">
                <Label>Ara</Label>
                <div className="relative mt-1">
                  <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Açıklama ara..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-8"
                  />
                </div>
              </div>
              <div>
                <Label>Kategori</Label>
                <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Tümü</SelectItem>
                    <SelectItem value="rent">Kira</SelectItem>
                    <SelectItem value="tax">Vergi</SelectItem>
                    <SelectItem value="salary">Maaş</SelectItem>
                    <SelectItem value="electricity">Elektrik</SelectItem>
                    <SelectItem value="water">Su</SelectItem>
                    <SelectItem value="internet">İnternet</SelectItem>
                    <SelectItem value="stationery">Kırtasiye</SelectItem>
                    <SelectItem value="bag">Poşet</SelectItem>
                    <SelectItem value="advertising">Reklam</SelectItem>
                    <SelectItem value="fixture">Demirbaş</SelectItem>
                    <SelectItem value="cleaning">Temizlik</SelectItem>
                    <SelectItem value="other">Diğer Gider</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Kaynak</Label>
                <Select value={paymentSourceFilter} onValueChange={setPaymentSourceFilter}>
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Tümü</SelectItem>
                    <SelectItem value="cash">Kasa</SelectItem>
                    <SelectItem value="bank">Banka</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Expenses Table */}
            {expensesLoading ? (
              <div className="flex justify-center p-8">
                <Loader2 className="w-8 h-8 animate-spin" />
              </div>
            ) : (
              <ResponsiveTable
                columns={[
                  {
                    key: "icon",
                    label: "",
                    render: () => <ArrowDownCircle className="w-5 h-5 text-red-600" />
                  },
                  {
                    key: "date",
                    label: "Tarih",
                    render: (item) => {
                      const date = (item.timestamp as any)?.toDate ? (item.timestamp as any).toDate() : item.timestamp
                      return (
                        <span>
                          {format(date as Date, "d MMM yyyy", { locale: tr })}
                        </span>
                      )
                    }
                  },
                  {
                    key: "category",
                    label: "Kategori",
                    render: (item) => <span className="font-medium">{getCategoryLabel(item.category)}</span>
                  },
                  {
                    key: "description",
                    label: "Açıklama",
                    hideOnMobile: true,
                    render: (item) => <span className="text-muted-foreground">{item.description}</span>
                  },
                  {
                    key: "source",
                    label: "Kaynak",
                    hideOnMobile: true,
                    render: (item) => getPaymentSourceLabel(item.paymentSource)
                  },
                  {
                    key: "amount",
                    label: "Tutar",
                    render: (item) => (
                      <span className="font-bold text-red-600">
                        -{formatCurrency(item.amount)}
                      </span>
                    )
                  },
                  {
                    key: "actions",
                    label: "",
                    render: (item) => (
                      <div className="flex justify-end gap-2">
                        <Button size="icon" variant="ghost" onClick={() => handleEdit(item)}>
                          <Pencil className="w-4 h-4" />
                        </Button>
                        <Button size="icon" variant="ghost" className="text-destructive" onClick={() => handleDelete(item)}>
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    )
                  }
                ]}
                data={expenseExpenses}
                itemKey={(item) => item.id}
                emptyMessage="Gider kaydı bulunamadı"
              />
            )}
          </Card>
        </TabsContent>

        <TabsContent value="payments" className="space-y-6">



          {showStats && supplierPaymentStats.length > 0 && (
            <div className="animate-in slide-in-from-top-4 duration-300">
              <StatsPanel
                items={supplierPaymentStats}
                total={totalSupplierPayments}
                type="payment"
              />
            </div>
          )}

          <Card className="p-6">
            {/* Supplier Payments Table */}
            {paymentsLoading ? (
              <div className="flex justify-center p-8">
                <Loader2 className="w-8 h-8 animate-spin" />
              </div>
            ) : (
              <ResponsiveTable
                columns={[
                  {
                    key: "date",
                    label: "Tarih",
                    render: (item) => (
                      <span>
                        {format(item.timestamp as Date, "d MMM yyyy", { locale: tr })}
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
                      <span className="font-bold text-orange-600">
                        -{formatCurrency(item.amount)}
                      </span>
                    )
                  },
                ]}
                data={supplierPayments}
                itemKey={(item) => item.id}
                emptyMessage="Tedarikçi ödemesi bulunamadı"
              />
            )}
          </Card>
        </TabsContent>
      </Tabs>

      <AddExpenseModal
        open={showAddModal}
        onOpenChange={setShowAddModal}
        expense={editingExpense}
      />
    </div>
  )
}

function StatsPanel({ items, total, type }: { items: { label: string; amount: number; count: number }[]; total: number; type: 'income' | 'expense' | 'payment' }) {
  const isIncome = type === 'income'
  const isPayment = type === 'payment'

  const colorClass = isIncome ? "text-green-600" : isPayment ? "text-orange-600" : "text-red-600"
  const bgColorClass = isIncome ? "bg-green-600" : isPayment ? "bg-orange-600" : "bg-red-600"
  const Icon = isIncome ? TrendingUp : isPayment ? TruckIcon : TrendingDown

  return (
    <Card className="border-none shadow-sm bg-muted/30">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
          <BarChart3 className="w-4 h-4" />
          {isIncome ? "Gelir Dağılımı" : isPayment ? "Ödeme Dağılımı" : "Gider Dağılımı"}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {items.map((item, index) => {
            const percentage = total > 0 ? (item.amount / total) * 100 : 0

            return (
              <div key={index} className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium truncate pr-2" title={item.label}>{item.label}</span>
                  <span className="text-xs text-muted-foreground">{item.count} Adet</span>
                </div>
                <div className="flex items-baseline justify-between">
                  <span className={cn("text-lg font-bold", colorClass)}>
                    {formatCurrency(item.amount)}
                  </span>
                  <span className="text-xs font-medium text-muted-foreground">
                    %{percentage.toFixed(1)}
                  </span>
                </div>
                <div className="h-2 w-full bg-muted rounded-full overflow-hidden">
                  <div
                    className={cn("h-full rounded-full transition-all duration-500", bgColorClass)}
                    style={{ width: `${percentage}%` }}
                  />
                </div>
              </div>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}

function TruckIcon(props: any) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" />
      <path d="M15 18H9" />
      <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14" />
      <circle cx="17" cy="18" r="2" />
      <circle cx="7" cy="18" r="2" />
    </svg>
  )
}
