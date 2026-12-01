"use client"

import { useState, useEffect } from "react"
import { useParams, useRouter } from "next/navigation"
import { useCustomerLedger } from "@/hooks/use-customer-ledger"
import { useCustomersContext } from "@/contexts/customers-context"
import { addCustomerPayment, addManualCustomerDebt, updateCustomer } from "@/hooks/use-customers"
import { useAuth } from "@/contexts/auth-context"
import { useToast } from "@/hooks/use-toast"
import { useAppHeader } from "@/contexts/app-header-context"
import { format } from "date-fns"
import { tr as trLocale } from "date-fns/locale"
import { CustomerPaymentMethod } from "@/types"

import { 
  Loader2, ChevronRight, AlertTriangle, Pencil, Banknote, CreditCard, Receipt, Edit3, Store, ArrowLeftRight
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ManualCustomerDebtModal } from "@/components/manual-customer-debt-modal"
import { formatCurrency } from "@/lib/utils/number-format"

function getPaymentMethodMeta(method?: CustomerPaymentMethod | null) {
  if (method === "cash") {
    return {
      label: "Nakit",
      icon: Banknote,
      className: "bg-emerald-50 text-emerald-700 border-emerald-200",
    }
  }

  if (method === "card") {
    return {
      label: "Kart",
      icon: CreditCard,
      className: "bg-sky-50 text-sky-700 border-sky-200",
    }
  }

  if (method === "eft") {
    return {
      label: "Havale / EFT",
      icon: Receipt,
      className: "bg-violet-50 text-violet-700 border-violet-200",
    }
  }

  return null
}

export function CustomerDetailContent() {
  const { id } = useParams()
  const router = useRouter()
  const { customers, loading: customersLoading } = useCustomersContext()
  const { ledger, loading: ledgerLoading } = useCustomerLedger(typeof id === 'string' ? id : null)
  const { setHeaderButtons } = useAppHeader()
  const { user, loading: authLoading } = useAuth()
  const { toast } = useToast()

  const customerId = typeof id === 'string' ? id : ""
  const customer = customers.find(c => c.id === customerId)

  const [isPaymentDialogOpen, setIsPaymentDialogOpen] = useState(false)
  const [isManualDebtDialogOpen, setIsManualDebtDialogOpen] = useState(false)
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const [editFormData, setEditFormData] = useState({ name: "", phone: "" })
  const [paymentData, setPaymentData] = useState({
    amount: "",
    paymentMethod: "cash" as CustomerPaymentMethod,
  })

  // Clear App Header
  useEffect(() => {
    setHeaderButtons([])
    return () => setHeaderButtons([])
  }, [setHeaderButtons])

  useEffect(() => {
    if (customer && isEditDialogOpen) {
      setEditFormData({ name: customer.name, phone: customer.phone || "" })
    }
  }, [customer, isEditDialogOpen])

  if (authLoading || customersLoading || (!customer && !ledgerLoading)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F9FAFB]">
        <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
      </div>
    )
  }

  if (!customer) {
    return (
      <div className="min-h-screen bg-[#F9FAFB] flex flex-col items-center justify-center">
        <AlertTriangle className="w-8 h-8 text-red-500 mb-3" />
        <p className="text-[15px] font-medium text-zinc-900 mb-1">Müşteri Bulunamadı</p>
        <p className="text-[13px] text-zinc-500 mb-4">İstediğiniz müşteri kaydı silinmiş olabilir.</p>
        <Button onClick={() => router.push("/customers")} variant="outline" className="h-9 text-[13px] bg-white border-zinc-200">
          Listeye Dön
        </Button>
      </div>
    )
  }

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editFormData.name || !editFormData.phone) return;
    setIsSubmitting(true)
    try {
      await updateCustomer(customer.id, { name: editFormData.name.trim(), phone: editFormData.phone.trim() })
      toast({ title: "Başarılı", description: "Müşteri güncellendi" })
      setIsEditDialogOpen(false)
    } catch (e: any) {
      toast({ title: "Hata", description: "Güncelleme başarısız", variant: "destructive" })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return;
    const amount = parseFloat(paymentData.amount)
    if (!amount || amount <= 0) return;

    if (amount > customer.totalBalance) {
       toast({ title: "Uyarı", description: "Tutar kalan borçtan fazla olamaz", variant: "destructive" })
       return
    }

    setIsSubmitting(true)
    try {
      await addCustomerPayment(customer.id, amount, paymentData.paymentMethod, user.uid)
      toast({ title: "Tahsilat Başarılı", description: `${formatCurrency(amount)} tahsil edildi` })
      setIsPaymentDialogOpen(false)
      setPaymentData({ amount: "", paymentMethod: "cash" })
    } catch (error: any) {
      toast({ title: "Hata", description: "Tahsilat kaydedilemedi", variant: "destructive" })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleSubmitManualDebt = async (amount: number, type: "add" | "subtract", description: string) => {
    if (!user) return;
    try {
      await addManualCustomerDebt(customer.id, amount, type, description, user.uid)
      toast({ title: "İşlem Başarılı", description: `Müşteriye ${formatCurrency(amount)} ${type === "add" ? "borç" : "ödeme"} eklendi` })
    } catch (error: any) {
      toast({ title: "Hata", description: "İşlem kaydedilemedi", variant: "destructive" })
      throw error;
    }
  }

  // Recalculate running balances (assuming ledger is newest-first directly from hook)
  const transactionsWithRunningBalance = (() => {
    const reversed = [...ledger].reverse();
    let currentBal = 0;
    const result = reversed.map(t => {
      currentBal += t.balanceChange;
      return { ...t, runningBalance: currentBal };
    });
    return result.reverse();
  })();

  const isDebtor = customer.totalBalance > 0

  return (
    <div className="min-h-screen bg-[#F9FAFB] text-zinc-900 font-sans">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">

        {/* Breadcrumb */}
        <div className="flex items-center gap-1.5 mb-6">
          <button 
            onClick={() => router.push("/customers")}
            className="text-[13px] font-medium text-blue-600 hover:text-blue-700 transition-colors"
          >
            Müşteriler
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />
          <span className="text-[13px] text-zinc-500 font-mono">
            {customer.id.substring(0, 8)}...
          </span>
        </div>

        {/* Header Section */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6 mb-8">
            <div>
              <div className="flex items-center gap-3">
                <h1 className="text-[28px] sm:text-[32px] font-semibold text-zinc-900 tracking-tight leading-tight">
                  {customer.name}
                </h1>
              </div>
              <p className="text-[14px] text-zinc-500 mt-1 flex items-center gap-2">
                 Telefon: {customer.phone || "Belirtilmemiş"}
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsEditDialogOpen(true)}
                className="h-9 gap-2 text-[13px] font-medium bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-50 shadow-sm rounded-lg"
              >
                <Pencil className="w-3.5 h-3.5" />
                Düzenle
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsManualDebtDialogOpen(true)}
                className="h-9 gap-2 text-[13px] font-medium bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-50 shadow-sm rounded-lg"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Manuel İşlem
              </Button>
            </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 lg:gap-16">
          
          {/* Main Left Content: Timeline / Movements */}
          <div className="lg:col-span-2">
            <h2 className="text-[15px] font-semibold text-zinc-900 mb-5">Hesap Hareketleri</h2>
            <div className="relative pb-8">
              <div className="absolute left-[10.5px] top-0 bottom-0 w-px bg-zinc-200" />
              
              {ledgerLoading ? (
                 <div className="pl-10">
                   <Loader2 className="w-5 h-5 animate-spin text-zinc-400" />
                 </div>
              ) : transactionsWithRunningBalance.length === 0 ? (
                 <div className="pl-10">
                    <p className="text-[13px] text-zinc-500 py-2">Hesap geçmişi henüz yok.</p>
                 </div>
              ) : (
                <div className="space-y-6">
                  {transactionsWithRunningBalance.map((tr) => {
                    const isIncrease = tr.balanceChange > 0;
                    const relatedSaleId =
                      tr.type === "credit_sale" ? tr.id : (tr.saleId || tr.rawData?.saleId)
                    const paymentMethodMeta = getPaymentMethodMeta(tr.paymentMethod)
                    const PaymentMethodIcon = paymentMethodMeta?.icon
                    return (
                      <div key={tr.id} className="relative flex gap-4 items-start group">
                        {/* Status Type Icon */}
                        <div className={`relative z-10 w-[22px] h-[22px] rounded-full border-2 flex items-center justify-center flex-shrink-0 mt-0.5
                          ${tr.type === "credit_sale" ? "bg-orange-100 border-orange-300" :
                            tr.type === "payment" ? "bg-emerald-100 border-emerald-300" :
                            tr.type === "refund" ? "bg-red-100 border-red-300" :
                            "bg-blue-100 border-blue-300" }
                        `}>
                           {tr.type === "credit_sale" && <Store className="w-3 h-3 text-orange-600" />}
                           {tr.type === "payment" && <Banknote className="w-3 h-3 text-emerald-600" />}
                           {tr.type === "manual_debt" && <Edit3 className="w-3 h-3 text-blue-600" />}
                           {tr.type === "refund" && <ArrowLeftRight className="w-3 h-3 text-red-600" />}
                        </div>

                        {/* Content details */}
                        <div className="pt-0.5 flex-1 min-w-0">
                           <div className="flex flex-wrap items-baseline justify-between gap-2 mb-1">
                              <p className="text-[14px] font-medium text-zinc-900 leading-tight">
                                {tr.type === "credit_sale" ? "Veresiye Satış" :
                                 tr.type === "payment" ? "Tahsilat" :
                                 tr.type === "refund" ? "İade (Kredi Düşümü)" :
                                 "Manuel Bakiye İşlemi"}
                              </p>
                              {/* Display Amount Diff */}
                              <span className={`text-[14px] font-semibold tabular-nums ${isIncrease ? 'text-red-600' : 'text-emerald-600'}`}>
                                {isIncrease ? "+" : ""}{formatCurrency(tr.balanceChange)}
                              </span>
                           </div>

                           <div className="flex items-center gap-3">
                             <p className="text-[13px] text-zinc-500">
                               {format(tr.timestamp, "d MMM yyyy, HH:mm", { locale: trLocale })}
                             </p>
                             {tr.description && tr.description !== "Veresiye Satış" && (
                                <>
                                  <span className="w-1 h-1 rounded-full bg-zinc-300" />
                                 <p className="text-[13px] text-zinc-600 font-medium truncate max-w-[200px] sm:max-w-md">
                                     {tr.description}
                                  </p>
                                </>
                             )}
                           </div>

                           <div className="mt-2 flex flex-wrap items-center gap-2">
                             {paymentMethodMeta && (
                               <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] font-medium ${paymentMethodMeta.className}`}>
                                 {PaymentMethodIcon && <PaymentMethodIcon className="w-3 h-3" />}
                                 {paymentMethodMeta.label}
                               </span>
                             )}
                             {relatedSaleId && (
                               <Button
                                 type="button"
                                 variant="outline"
                                 size="sm"
                                 className="h-7 px-2.5 text-[11px] bg-white border-zinc-200"
                                 onClick={() => router.push(`/refund/${relatedSaleId}`)}
                               >
                                 Satış Detayı
                               </Button>
                             )}
                           </div>

                           {/* Running Balance */}
                           <div className="mt-2 inline-flex items-center px-2 py-1 bg-zinc-50 border border-zinc-100 rounded text-[12px] font-medium text-zinc-500">
                              Kalan Bakiye: <span className="tabular-nums text-zinc-700 ml-1.5">{formatCurrency(tr.runningBalance)}</span>
                           </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Sidebar Content */}
          <div className="lg:col-span-1">
             <div className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden sticky top-8">
               
               {/* Financial Status Summary */}
               <div className="p-6 border-b border-zinc-100">
                 <h3 className="text-[13px] font-medium text-zinc-500 uppercase tracking-widest mb-3">Mali Durum</h3>
                 
                 <div className="flex items-end justify-between mb-1">
                   <span className="text-[14px] text-zinc-600">Güncel Borç</span>
                   <span className={`text-[24px] font-semibold tabular-nums leading-none tracking-tight ${isDebtor ? 'text-red-600' : 'text-emerald-600'}`}>
                     {formatCurrency(customer.totalBalance)}
                   </span>
                 </div>
                 
                 {isDebtor ? (
                   <p className="text-[12px] text-red-600 font-medium">Bu müşteri size borçlu durumda.</p>
                 ) : (
                   <p className="text-[12px] text-emerald-600 font-medium">Müşterinin mevcut borcu bulunmuyor.</p>
                 )}
               </div>

               {/* Collect Payment Area */}
               <div className="p-6 bg-zinc-50/50">
                 <h3 className="text-[14px] font-medium text-zinc-900 mb-4">Hızlı Tahsilat Al</h3>
                 <div className="w-full space-y-3">
                   <Button 
                      className="w-full bg-zinc-900 text-white hover:bg-zinc-800 shadow-sm"
                      onClick={() => setIsPaymentDialogOpen(true)}
                      disabled={!isDebtor}
                   >
                      Para Tahsil Et
                   </Button>
                   {!isDebtor && (
                      <p className="text-[12px] text-zinc-500 text-center">Tahsilat işlemi için borç bakiyesi gerekir.</p>
                   )}
                 </div>
               </div>
             </div>
          </div>

        </div>

        {/* Payment Modal */}
        <Dialog open={isPaymentDialogOpen} onOpenChange={setIsPaymentDialogOpen}>
          <DialogContent className="sm:max-w-[425px]">
            <DialogHeader>
              <DialogTitle>Tahsilat Al</DialogTitle>
            </DialogHeader>
            <form onSubmit={handlePaymentSubmit} className="space-y-5 pt-2">
              {/* Payment Alert Warning */}
              <div className="bg-blue-50 border border-blue-100 rounded-lg p-3 flex gap-3 text-blue-700 text-[13px] leading-relaxed">
                  <Banknote className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <p>Alınan tahsilat otomatik olarak müşterinin toplam <strong>{formatCurrency(customer.totalBalance)}</strong> borcundan düşülecektir.</p>
              </div>

              <div className="space-y-4">
                <div className="space-y-2">
                  <Label className="text-zinc-600 text-[13px]">Ödenen Tutar</Label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 font-medium">₺</span>
                    <Input 
                      type="number" step="0.01" value={paymentData.amount} 
                      onChange={(e) => setPaymentData({ ...paymentData, amount: e.target.value })} 
                      autoFocus required className="text-lg tabular-nums pl-8 border-zinc-200 focus:border-blue-400 focus:ring-blue-500/20" 
                      placeholder="0.00"
                    />
                  </div>
                  <div className="flex gap-2 pt-1">
                    <Button type="button" variant="outline" size="sm" className="h-7 text-[12px] bg-zinc-50 border-zinc-200" onClick={() => setPaymentData(p => ({...p, amount: customer.totalBalance.toString()}))}>Bağla (Tümü)</Button>
                    <Button type="button" variant="outline" size="sm" className="h-7 text-[12px] bg-zinc-50 border-zinc-200" onClick={() => setPaymentData(p => ({...p, amount: "100"}))}>100</Button>
                    <Button type="button" variant="outline" size="sm" className="h-7 text-[12px] bg-zinc-50 border-zinc-200" onClick={() => setPaymentData(p => ({...p, amount: "500"}))}>500</Button>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-zinc-600 text-[13px]">Ödeme Yöntemi</Label>
                  <Select
                    value={paymentData.paymentMethod}
                    onValueChange={(value) => setPaymentData({ ...paymentData, paymentMethod: value as CustomerPaymentMethod })}
                  >
                    <SelectTrigger className="border-zinc-200 focus:border-blue-400 focus:ring-blue-500/20">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cash"><div className="flex items-center gap-2"><Banknote className="w-4 h-4 text-zinc-400"/> Nakit</div></SelectItem>
                      <SelectItem value="card"><div className="flex items-center gap-2"><CreditCard className="w-4 h-4 text-zinc-400"/> Kredi Kartı</div></SelectItem>
                      <SelectItem value="eft"><div className="flex items-center gap-2"><Receipt className="w-4 h-4 text-zinc-400"/> Havale / EFT</div></SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="flex justify-end pt-2">
                <Button type="submit" disabled={isSubmitting} className="w-full bg-blue-600 hover:bg-blue-700 text-white">
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin"/> : "Tahsilatı Tamamla"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        {/* Edit Customer Modal */}
        <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
          <DialogContent className="sm:max-w-[425px]">
            <DialogHeader>
              <DialogTitle>Müşteri Bilgileri</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleEditSubmit} className="space-y-4 pt-4">
              <div className="space-y-2">
                <Label className="text-zinc-600 text-[13px]">Ad Soyad / Unvan</Label>
                <Input value={editFormData.name} onChange={e => setEditFormData({...editFormData, name: e.target.value})} className="border-zinc-200 focus:border-blue-400 focus:ring-blue-500/20" required/>
              </div>
              <div className="space-y-2">
                <Label className="text-zinc-600 text-[13px]">Telefon No</Label>
                <Input value={editFormData.phone} onChange={e => setEditFormData({...editFormData, phone: e.target.value})} className="border-zinc-200 focus:border-blue-400 focus:ring-blue-500/20" required/>
              </div>
              <div className="pt-2">
                 <Button type="submit" className="w-full bg-blue-600 hover:bg-blue-700 text-white" disabled={isSubmitting}>
                   {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin"/> : "Değişiklikleri Kaydet"}
                 </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        <ManualCustomerDebtModal
          open={isManualDebtDialogOpen}
          onOpenChange={setIsManualDebtDialogOpen}
          customer={customer}
          onSubmit={handleSubmitManualDebt}
        />

      </div>
    </div>
  )
}
