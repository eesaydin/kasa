"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { X, Loader2, DollarSign } from "lucide-react"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/ui/switch"
import { useSupplierActions } from "@/hooks/use-suppliers"
import { useToast } from "@/hooks/use-toast"
import { Supplier } from "@/types"

interface SupplierPaymentModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  supplier: Supplier | null
}

export function SupplierPaymentModal({ open, onOpenChange, supplier }: SupplierPaymentModalProps) {
  const [amount, setAmount] = useState("")
  const [paymentMethod, setPaymentMethod] = useState<"eft" | "cash" | "check">("eft")
  const [description, setDescription] = useState("")

  // Cepten ödeme state'leri
  const [isPocketPayment, setIsPocketPayment] = useState(false)
  const [pocketAmount, setPocketAmount] = useState("")

  const { makePayment, isProcessing } = useSupplierActions()
  const { toast } = useToast()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!supplier) return

    const officialPaymentAmount = parseFloat(amount) || 0
    const extraPocketAmount = isPocketPayment ? (parseFloat(pocketAmount) || 0) : 0

    const totalPaymentAmount = officialPaymentAmount + extraPocketAmount

    if (totalPaymentAmount <= 0) {
      toast({
        title: "Hata",
        description: "Geçerli bir tutar girin",
        variant: "destructive",
      })
      return
    }

    if (totalPaymentAmount > supplier.totalBalance) {
      const confirmed = window.confirm(
        `Toplam ödeme tutarı (₺${totalPaymentAmount}) mevcut borçtan (₺${supplier.totalBalance}) fazla. Devam etmek istiyor musunuz?`
      )
      if (!confirmed) return
    }

    try {
      await makePayment(
        supplier.id,
        officialPaymentAmount,
        paymentMethod,
        description || undefined,
        extraPocketAmount
      )

      toast({
        title: "Ödeme Başarılı",
        description: `${supplier.name}'e toplam ₺${totalPaymentAmount.toFixed(2)} ödeme yapıldı`,
      })
      onOpenChange(false)
      setAmount("")
      setPocketAmount("")
      setIsPocketPayment(false)
      setDescription("")
    } catch (error: any) {
      toast({
        title: "Hata",
        description: error.message || "Ödeme başarısız",
        variant: "destructive",
      })
    }
  }

  if (!open || !supplier) return null

  const officialPayment = parseFloat(amount || "0")
  const extraPocket = isPocketPayment ? parseFloat(pocketAmount || "0") : 0
  const totalPayment = officialPayment + extraPocket
  const remainingBalance = supplier.totalBalance - totalPayment

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-2 sm:p-4 z-50">
      <Card className="w-full max-w-md bg-card border border-border max-h-[95vh] sm:max-h-[90vh] overflow-y-auto">
        <div className="p-4 sm:p-6">
          <div className="flex items-center justify-between mb-4 sm:mb-6">
            <h2 className="text-lg sm:text-xl font-bold text-foreground">Tedarikçi Ödemesi</h2>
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
                Borç: <span className="font-bold text-destructive">₺{supplier.totalBalance.toFixed(2)}</span>
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3 sm:space-y-4">
            <div>
              <div className="flex items-center justify-between">
                <Label htmlFor="amount" className="text-xs sm:text-sm">Resmi Ödeme Tutarı (TL)</Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 text-[10px] text-blue-600 hover:text-blue-700 hover:bg-blue-50 px-2"
                  onClick={() => setAmount(Math.max(0, supplier.totalBalance).toFixed(2))}
                >
                  Tüm Borcu Seç
                </Button>
              </div>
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
                className="h-10 mt-1"
              />
              <p className="text-[10px] sm:text-xs text-muted-foreground mt-1">
                Muhasebeye yansıyacak tutar
              </p>
            </div>

            <div className="flex items-center space-x-2 py-1 sm:py-2">
              <Switch
                id="pocket-payment"
                checked={isPocketPayment}
                onCheckedChange={setIsPocketPayment}
                disabled={isProcessing}
              />
              <Label htmlFor="pocket-payment" className="text-xs sm:text-sm">Cepten Ödeme Ekle</Label>
            </div>

            {isPocketPayment && (
              <div className="pl-3 sm:pl-4 border-l-2 border-primary/20">
                <Label htmlFor="pocketAmount" className="text-xs sm:text-sm">Cepten Ödenen (TL)</Label>
                <Input
                  id="pocketAmount"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  value={pocketAmount}
                  onChange={(e) => setPocketAmount(e.target.value)}
                  placeholder="0.00"
                  disabled={isProcessing}
                  className="h-10 mt-1"
                />
                <p className="text-[10px] sm:text-xs text-muted-foreground mt-1">
                  Sadece borçtan düşülür
                </p>
              </div>
            )}

            <div>
              <Label htmlFor="paymentMethod" className="text-xs sm:text-sm">Ödeme Yöntemi *</Label>
              <Select value={paymentMethod} onValueChange={(value: any) => setPaymentMethod(value)} disabled={isProcessing}>
                <SelectTrigger className="h-10 mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="eft">EFT / Havale</SelectItem>
                  <SelectItem value="cash">Nakit</SelectItem>
                  <SelectItem value="check">Çek</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label htmlFor="description" className="text-xs sm:text-sm">Açıklama</Label>
              <Textarea
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ödeme ile ilgili not (opsiyonel)"
                disabled={isProcessing}
                rows={2}
                className="mt-1"
              />
            </div>

            {totalPayment > 0 && (
              <div className="p-2.5 sm:p-3 bg-primary/10 rounded-lg space-y-1">
                <div className="flex justify-between text-xs sm:text-sm">
                  <span className="text-muted-foreground">Resmi:</span>
                  <span className="font-medium">₺{officialPayment.toFixed(2)}</span>
                </div>
                {extraPocket > 0 && (
                  <div className="flex justify-between text-xs sm:text-sm">
                    <span className="text-muted-foreground">Cepten:</span>
                    <span className="font-medium">₺{extraPocket.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between text-xs sm:text-sm border-t border-primary/20 pt-1 mt-1">
                  <span className="font-semibold">Toplam:</span>
                  <span className="font-bold">₺{totalPayment.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-xs sm:text-sm pt-1">
                  <span className="text-muted-foreground">Kalan:</span>
                  <span className="font-bold text-primary">₺{remainingBalance.toFixed(2)}</span>
                </div>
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
              <Button type="submit" className="flex-1 h-10 sm:h-11 text-sm" disabled={isProcessing || totalPayment <= 0}>
                {isProcessing ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    <span className="hidden sm:inline">Ödeniyor...</span>
                    <span className="sm:hidden">...</span>
                  </>
                ) : (
                  <>
                    <span className="hidden sm:inline">Ödemeyi Onayla</span>
                    <span className="sm:hidden">Öde</span>
                  </>
                )}
              </Button>
            </div>
          </form>
        </div>
      </Card>
    </div>
  )
}
