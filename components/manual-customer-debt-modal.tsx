"use client"

import { useState } from "react"
import { Loader2, PlusCircle, MinusCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { formatCurrency } from "@/lib/utils/number-format"
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { Customer } from "@/types"

interface ManualCustomerDebtModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  customer: Customer | null
  onSubmit: (amount: number, type: "add" | "subtract", description: string) => Promise<void>
}

export function ManualCustomerDebtModal({
  open,
  onOpenChange,
  customer,
  onSubmit,
}: ManualCustomerDebtModalProps) {
  const [formData, setFormData] = useState({
    amount: "",
    type: "add" as "add" | "subtract",
    description: "",
  })
  const [isSubmitting, setIsSubmitting] = useState(false)

  const resetForm = () => {
    setFormData({
      amount: "",
      type: "add",
      description: "",
    })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    const amount = parseFloat(formData.amount)
    if (!amount || amount <= 0) {
      return
    }

    setIsSubmitting(true)

    try {
      await onSubmit(amount, formData.type, formData.description.trim())
      resetForm()
      onOpenChange(false)
    } catch (error) {
      // Error will be handled by parent
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleOpenChange = (newOpen: boolean) => {
    if (!isSubmitting) {
      if (!newOpen) {
        resetForm()
      }
      onOpenChange(newOpen)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Manuel Borç İşlemi</DialogTitle>
          <DialogDescription>
            {customer?.name} - Mevcut Borç: {customer?.totalBalance ? formatCurrency(customer.totalBalance) : formatCurrency(0)}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="debtType">İşlem Tipi *</Label>
            <Select
              value={formData.type}
              onValueChange={(value: "add" | "subtract") =>
                setFormData({ ...formData, type: value })
              }
              disabled={isSubmitting}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="add">
                  <div className="flex items-center gap-2">
                    <PlusCircle className="w-4 h-4 text-red-600" />
                    <span>Borç Ekle</span>
                  </div>
                </SelectItem>
                <SelectItem value="subtract">
                  <div className="flex items-center gap-2">
                    <MinusCircle className="w-4 h-4 text-green-600" />
                    <span>Borç Düş</span>
                  </div>
                </SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground mt-1">
              {formData.type === "add"
                ? "Müşteri borcunu artırır (ör: hatalı kayıt düzeltme)"
                : "Müşteri borcunu azaltır (ör: el ile yapılan ödeme)"}
            </p>
          </div>

          <div>
            <Label htmlFor="amount">Tutar (TL) *</Label>
            <Input
              id="amount"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              value={formData.amount}
              onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
              placeholder="0.00"
              required
              disabled={isSubmitting}
            />
          </div>

          <div>
            <Label htmlFor="description">Açıklama *</Label>
            <Textarea
              id="description"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="İşlem sebebini açıklayın..."
              rows={3}
              required
              disabled={isSubmitting}
            />
            <p className="text-xs text-muted-foreground mt-1">
              Bu açıklama işlem geçmişinde görünecektir
            </p>
          </div>

          {/* Preview */}
          {formData.amount && parseFloat(formData.amount) > 0 && (
            <div className="p-4 bg-muted rounded-lg border border-border">
              <p className="text-sm text-muted-foreground mb-2">İşlem Özeti:</p>
              <div className="space-y-1 text-sm">
                <div className="flex justify-between">
                  <span>Mevcut Borç:</span>
                  <span className="font-semibold">{formatCurrency(customer?.totalBalance || 0)}</span>
                </div>
                <div className="flex justify-between">
                  <span>{formData.type === "add" ? "Eklenecek:" : "Düşülecek:"}</span>
                  <span
                    className={`font-semibold ${formData.type === "add" ? "text-red-600" : "text-green-600"}`}
                  >
                    {formData.type === "add" ? "+" : "-"}{formatCurrency(parseFloat(formData.amount))}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-border">
                  <span className="font-bold">Yeni Borç:</span>
                  <span className="font-bold text-foreground">
                    {formatCurrency(
                      (customer?.totalBalance || 0) +
                      (formData.type === "add" ? 1 : -1) * parseFloat(formData.amount)
                    )}
                  </span>
                </div>
              </div>
            </div>
          )}

          <div className="flex gap-2 pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={isSubmitting}
              className="flex-1"
            >
              İptal
            </Button>
            <Button type="submit" disabled={isSubmitting} className="flex-1">
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Kaydediliyor...
                </>
              ) : (
                "İşlemi Kaydet"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
