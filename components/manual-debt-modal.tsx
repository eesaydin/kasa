"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { X, Loader2, DollarSign, Plus, Minus } from "lucide-react"
import { Supplier, ManualDebtType } from "@/types"
import { useToast } from "@/hooks/use-toast"
import { formatCurrency } from "@/lib/utils/number-format"

interface ManualDebtModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  supplier: Supplier | null
  onSubmit: (supplierId: string, amount: number, type: ManualDebtType, reason: string) => Promise<void>
}

export function ManualDebtModal({ open, onOpenChange, supplier, onSubmit }: ManualDebtModalProps) {
  const [amount, setAmount] = useState("")
  const [type, setType] = useState<ManualDebtType>("increase")
  const [reason, setReason] = useState("")
  const [isProcessing, setIsProcessing] = useState(false)

  const { toast } = useToast()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!supplier) return

    const debtAmount = parseFloat(amount)
    if (isNaN(debtAmount) || debtAmount <= 0) {
      toast({
        title: "Hata",
        description: "Geçerli bir tutar girin",
        variant: "destructive",
      })
      return
    }

    if (!reason.trim()) {
      toast({
        title: "Hata",
        description: "Lütfen bir not/sebep girin",
        variant: "destructive",
      })
      return
    }

    // Borç azaltma kontrolü
    if (type === "decrease" && debtAmount > supplier.totalBalance) {
      toast({
        title: "Hata",
        description: `Azaltma tutarı (${formatCurrency(debtAmount)}) mevcut borçtan (${formatCurrency(supplier.totalBalance)}) fazla olamaz`,
        variant: "destructive",
      })
      return
    }

    setIsProcessing(true)
    try {
      await onSubmit(supplier.id, debtAmount, type, reason)
      toast({
        title: "İşlem Başarılı",
        description: `${supplier.name} için borç ${type === "increase" ? "artırıldı" : "azaltıldı"}`,
      })
      onOpenChange(false)
      setAmount("")
      setReason("")
      setType("increase")
    } catch (error: any) {
      toast({
        title: "Hata",
        description: error.message || "İşlem başarısız",
        variant: "destructive",
      })
    } finally {
      setIsProcessing(false)
    }
  }

  if (!open || !supplier) return null

  const newBalance = type === "increase"
    ? supplier.totalBalance + parseFloat(amount || "0")
    : supplier.totalBalance - parseFloat(amount || "0")

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-2 sm:p-4 z-50">
      <Card className="w-full max-w-md bg-card border border-border max-h-[95vh] sm:max-h-[90vh] overflow-y-auto">
        <div className="p-4 sm:p-6">
          <div className="flex items-center justify-between mb-4 sm:mb-6">
            <h2 className="text-lg sm:text-xl font-bold text-foreground">Manuel Borç Düzeltmesi</h2>
            <button
              onClick={() => onOpenChange(false)}
              className="text-muted-foreground hover:text-foreground p-1"
              disabled={isProcessing}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="mb-3 sm:mb-4 p-3 sm:p-4 bg-muted rounded-lg">
            <p className="text-xs sm:text-sm text-muted-foreground">Tedarikçi</p>
            <p className="font-semibold text-foreground text-sm sm:text-base">{supplier.name}</p>
            <div className="mt-1.5 sm:mt-2 flex items-center gap-2">
              <DollarSign className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-destructive" />
              <p className="text-xs sm:text-sm">
                Borç: <span className="font-bold text-destructive">{formatCurrency(supplier.totalBalance)}</span>
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3 sm:space-y-4">
            {/* İşlem Tipi */}
            <div>
              <Label className="text-xs sm:text-sm">İşlem Tipi *</Label>
              <div className="grid grid-cols-2 gap-2 sm:gap-3 mt-1.5 sm:mt-2">
                <button
                  type="button"
                  onClick={() => setType("increase")}
                  disabled={isProcessing}
                  className={`flex items-center justify-center gap-1.5 sm:gap-2 p-2.5 sm:p-3 rounded-lg border-2 transition-colors text-xs sm:text-sm ${type === "increase"
                      ? "border-red-500 bg-red-500/10 text-red-600"
                      : "border-border bg-background text-muted-foreground hover:border-primary"
                    }`}
                >
                  <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  Borç Artır
                </button>
                <button
                  type="button"
                  onClick={() => setType("decrease")}
                  disabled={isProcessing}
                  className={`flex items-center justify-center gap-1.5 sm:gap-2 p-2.5 sm:p-3 rounded-lg border-2 transition-colors text-xs sm:text-sm ${type === "decrease"
                      ? "border-green-500 bg-green-500/10 text-green-600"
                      : "border-border bg-background text-muted-foreground hover:border-primary"
                    }`}
                >
                  <Minus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  Borç Azalt
                </button>
              </div>
            </div>

            {/* Tutar */}
            <div>
              <Label htmlFor="amount" className="text-xs sm:text-sm">Tutar (TL) *</Label>
              <Input
                id="amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                disabled={isProcessing}
                required
                className="h-10 mt-1"
              />
            </div>

            {/* Sebep/Not */}
            <div>
              <Label htmlFor="reason" className="text-xs sm:text-sm">Sebep / Not *</Label>
              <Textarea
                id="reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Düzeltme sebebini açıklayın..."
                disabled={isProcessing}
                rows={2}
                required
                className="mt-1"
              />
            </div>

            {/* Önizleme */}
            {amount && parseFloat(amount) > 0 && (
              <div className={`p-2.5 sm:p-3 rounded-lg ${type === "increase" ? "bg-red-500/10" : "bg-green-500/10"
                }`}>
                <p className="text-xs sm:text-sm text-muted-foreground">Yeni Borç</p>
                <p className={`text-base sm:text-lg font-bold ${type === "increase" ? "text-red-600" : "text-green-600"
                  }`}>
                  {formatCurrency(newBalance)}
                </p>
                <p className="text-[10px] sm:text-xs text-muted-foreground mt-0.5 sm:mt-1">
                  {type === "increase" ? "+" : "-"}{formatCurrency(parseFloat(amount))}
                </p>
              </div>
            )}

            <div className="flex gap-2 sm:gap-3 pt-3 sm:pt-4">
              <Button
                type="button"
                onClick={() => onOpenChange(false)}
                variant="outline"
                className="flex-1 h-10 sm:h-11 text-sm"
                disabled={isProcessing}
              >
                İptal
              </Button>
              <Button type="submit" className="flex-1 h-10 sm:h-11 text-sm" disabled={isProcessing}>
                {isProcessing ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    <span className="hidden sm:inline">İşleniyor...</span>
                    <span className="sm:hidden">...</span>
                  </>
                ) : (
                  "Onayla"
                )}
              </Button>
            </div>
          </form>
        </div>
      </Card>
    </div>
  )
}
