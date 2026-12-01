"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { X, Loader2, ArrowUpCircle, ArrowDownCircle } from "lucide-react"
import { useExpenseActions } from "@/hooks/use-expenses"
import { useAuth } from "@/contexts/auth-context"
import { useToast } from "@/hooks/use-toast"
import { ExpenseCategory, PaymentSource, Expense, ExpenseType } from "@/types"
import { formatCurrency } from "@/lib/utils/number-format"

interface AddExpenseModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  expense?: Expense | null
}

export function AddExpenseModal({ open, onOpenChange, expense }: AddExpenseModalProps) {
  const [type, setType] = useState<ExpenseType>("expense")
  const [category, setCategory] = useState<ExpenseCategory>("rent")
  const [amount, setAmount] = useState("")
  const [paymentSource, setPaymentSource] = useState<PaymentSource>("cash")
  const [description, setDescription] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)

  const { user } = useAuth()
  const { toast } = useToast()
  const { addExpense, updateExpense } = useExpenseActions()

  useEffect(() => {
    if (expense) {
      setType(expense.type || "expense")
      setCategory(expense.category)
      setAmount(expense.amount.toString())
      setPaymentSource(expense.paymentSource)
      setDescription(expense.description)
    } else {
      resetForm()
    }
  }, [expense, open])

  const resetForm = () => {
    setType("expense")
    setCategory("rent")
    setAmount("")
    setPaymentSource("cash")
    setDescription("")
  }

  const handleTypeChange = (newType: ExpenseType) => {
    setType(newType)
    // Reset category to a valid default for the new type
    if (newType === "expense") {
      setCategory("rent")
    } else {
      setCategory("service")
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!user) {
      toast({
        title: "Hata",
        description: "Kullanıcı bilgisi bulunamadı",
        variant: "destructive",
      })
      return
    }

    if (!amount || parseFloat(amount) <= 0) {
      toast({
        title: "Hata",
        description: "Lütfen geçerli bir tutar girin",
        variant: "destructive",
      })
      return
    }



    setIsSubmitting(true)

    try {
      if (expense) {
        // Update existing expense
        await updateExpense(expense.id, {
          type,
          category,
          amount: parseFloat(amount),
          paymentSource,
          description: description.trim(),
        })

        toast({
          title: "Başarılı",
          description: "İşlem güncellendi",
        })
      } else {
        // Add new expense
        await addExpense(
          type,
          category,
          parseFloat(amount),
          paymentSource,
          description.trim(),
          user.uid
        )

        toast({
          title: "Başarılı",
          description: `${type === "income" ? "Gelir" : "Gider"} kaydedildi: ${formatCurrency(parseFloat(amount))}`,
        })
      }

      resetForm()
      onOpenChange(false)
    } catch (error: any) {
      console.error("Kaydetme hatası:", error)
      toast({
        title: "Hata",
        description: error.message || "İşlem kaydedilemedi",
        variant: "destructive",
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-2 sm:p-4 z-50">
      <Card className="w-full max-w-md max-h-[95vh] sm:max-h-[90vh] overflow-y-auto bg-card border border-border">
        <form onSubmit={handleSubmit} className="p-4 sm:p-6">
          {/* Header */}
          <div className="flex items-center justify-between mb-4 sm:mb-6">
            <h2 className="text-lg sm:text-xl font-bold text-foreground">
              {expense ? "İşlemi Düzenle" : "Gelir/Gider Ekle"}
            </h2>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="text-muted-foreground hover:text-foreground p-1"
              disabled={isSubmitting}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Type Selection */}
          <div className="mb-4 sm:mb-6">
            <Tabs value={type} onValueChange={(v) => handleTypeChange(v as ExpenseType)} className="w-full">
              <TabsList className="grid w-full grid-cols-2 h-10 sm:h-11">
                <TabsTrigger value="expense" className="text-xs sm:text-sm">
                  <ArrowDownCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 mr-1.5 sm:mr-2" />
                  Gider
                </TabsTrigger>
                <TabsTrigger value="income" className="text-xs sm:text-sm">
                  <ArrowUpCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 mr-1.5 sm:mr-2" />
                  Gelir
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          {/* Category Dropdown */}
          <div className="mb-3 sm:mb-4">
            <Label className="mb-1.5 sm:mb-2 block text-xs sm:text-sm">Kategori *</Label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
              className="w-full px-3 py-2.5 h-10 bg-background border border-border rounded-lg text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary touch-manipulation"
              disabled={isSubmitting}
              required
            >
              {type === "expense" ? (
                <>
                  <option value="rent">Kira</option>
                  <option value="tax">Vergi</option>
                  <option value="salary">Maaş</option>
                  <option value="electricity">Elektrik</option>
                  <option value="water">Su</option>
                  <option value="internet">İnternet</option>
                  <option value="stationery">Kırtasiye</option>
                  <option value="bag">Poşet</option>
                  <option value="advertising">Reklam</option>
                  <option value="fixture">Demirbaş</option>
                  <option value="cleaning">Temizlik</option>
                  <option value="other">Diğer Gider</option>
                </>
              ) : (
                <>
                  <option value="product_sale">Ürün Satışı</option>
                  <option value="service">Hizmet Geliri</option>
                  <option value="consulting">Danışmanlık</option>
                  <option value="photocopy">Fotokopi</option>
                  <option value="other_income">Diğer Gelir</option>
                </>
              )}
            </select>
          </div>

          {/* Amount Input */}
          <div className="mb-3 sm:mb-4">
            <Label className="mb-1.5 sm:mb-2 block text-xs sm:text-sm">Tutar (₺) *</Label>
            <Input
              type="number"
              inputMode="decimal"
              step="0.01"
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="bg-background border-border text-foreground placeholder:text-muted-foreground h-10"
              disabled={isSubmitting}
              required
            />
          </div>

          {/* Payment Source Dropdown */}
          <div className="mb-3 sm:mb-4">
            <Label className="mb-1.5 sm:mb-2 block text-xs sm:text-sm">Ödeme Kaynağı *</Label>
            <select
              value={paymentSource}
              onChange={(e) => setPaymentSource(e.target.value as PaymentSource)}
              className="w-full px-3 py-2.5 h-10 bg-background border border-border rounded-lg text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary touch-manipulation"
              disabled={isSubmitting}
              required
            >
              <option value="cash">Kasa</option>
              <option value="bank">Banka</option>
            </select>
          </div>

          {/* Description Textarea */}
          <div className="mb-4 sm:mb-6">
            <Label className="mb-1.5 sm:mb-2 block text-xs sm:text-sm">Açıklama (Opsiyonel)</Label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={type === "expense" ? "Gider açıklaması..." : "Gelir açıklaması..."}
              className="w-full px-3 py-2 bg-background border border-border rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary resize-none touch-manipulation"
              rows={2}
              disabled={isSubmitting}
            />
          </div>

          {/* Buttons */}
          <div className="flex gap-2 sm:gap-3">
            <Button
              type="button"
              onClick={() => onOpenChange(false)}
              variant="outline"
              className="flex-1 border-border text-foreground hover:bg-muted h-10 sm:h-11 text-sm"
              disabled={isSubmitting}
            >
              İptal
            </Button>
            <Button
              type="submit"
              className="flex-1 font-semibold h-10 sm:h-11 text-sm"
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  <span className="hidden sm:inline">Kaydediliyor...</span>
                  <span className="sm:hidden">...</span>
                </>
              ) : (
                <span className="truncate">
                  {type === "income" ? "Gelir Kaydet" : "Gider Kaydet"}
                </span>
              )}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  )
}
