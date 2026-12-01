"use client"

import { useEffect, useState } from "react"
import { Loader2, Globe } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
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
import { SaleChannel } from "@/types"
import { getNetRate } from "@/lib/utils/commission"
const DEFAULT_CHANNEL: SaleChannel = "getir"

interface InternetSaleFormData {
  channel: SaleChannel
  channelNote: string
  platformPrice: string
  customPrice: string
}

const getInitialFormData = (cartTotal: number): InternetSaleFormData => ({
  channel: DEFAULT_CHANNEL,
  channelNote: "",
  platformPrice: cartTotal.toString(),
  customPrice: (cartTotal * getNetRate(DEFAULT_CHANNEL)).toFixed(2),
})

interface InternetSaleModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (channel: SaleChannel, channelNote: string | null, customPrice: number) => Promise<void>
  cartTotal: number
}

export function InternetSaleModal({
  open,
  onOpenChange,
  onSubmit,
  cartTotal,
}: InternetSaleModalProps) {
  const [formData, setFormData] = useState(() => getInitialFormData(cartTotal))
  const [isSubmitting, setIsSubmitting] = useState(false)

  const resetForm = () => {
    setFormData(getInitialFormData(cartTotal))
  }

  useEffect(() => {
    if (open) {
      setFormData(getInitialFormData(cartTotal))
    }
  }, [open, cartTotal])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    const price = parseFloat(formData.customPrice)
    if (!price || price <= 0) {
      return
    }

    if (formData.channel === "other" && !formData.channelNote.trim()) {
      return
    }

    setIsSubmitting(true)

    try {
      await onSubmit(
        formData.channel,
        formData.channel === "other" ? formData.channelNote.trim() : null,
        price
      )
      resetForm()
      onOpenChange(false)
    } catch (error) {
      // Error handled by parent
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

  // Kanal değiştiğinde fiyatları sıfırla (komisyon oranına göre)
  const handleChannelChange = (channel: SaleChannel) => {
    const rate = getNetRate(channel)
    const currentPlatformPrice = parseFloat(formData.platformPrice)
    const price = !isNaN(currentPlatformPrice) ? currentPlatformPrice : cartTotal
    setFormData({
      ...formData,
      channel,
      platformPrice: price.toString(),
      customPrice: (price * rate).toFixed(2),
    })
  }

  const handlePlatformPriceChange = (value: string) => {
    const price = parseFloat(value)
    const rate = getNetRate(formData.channel)
    if (!isNaN(price)) {
      setFormData({
        ...formData,
        platformPrice: value,
        customPrice: (price * rate).toFixed(2)
      })
    } else {
      setFormData({
        ...formData,
        platformPrice: value,
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Globe className="w-5 h-5" />
            İnternetten Satış
          </DialogTitle>
          <DialogDescription>
            Online platformlardan gelen satışları kaydedin
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="channel">Satış Platformu *</Label>
            <Select
              value={formData.channel}
              onValueChange={handleChannelChange}
              disabled={isSubmitting}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="getir">
                  <div className="flex items-center justify-between w-full gap-3">
                    <span className="text-foreground font-medium">Getir</span>
                    <span className="text-xs font-mono text-muted-foreground">%26</span>
                  </div>
                </SelectItem>
                <SelectItem value="trendyol">
                  <div className="flex items-center justify-between w-full gap-3">
                    <span className="text-foreground font-medium">Trendyol</span>
                    <span className="text-xs font-mono text-muted-foreground">%26</span>
                  </div>
                </SelectItem>
                <SelectItem value="yemeksepeti">
                  <div className="flex items-center justify-between w-full gap-3">
                    <span className="text-foreground font-medium">Yemeksepeti</span>
                    <span className="text-xs font-mono text-muted-foreground">%22</span>
                  </div>
                </SelectItem>
                <SelectItem value="other">
                  <div className="flex items-center justify-between w-full gap-3">
                    <span>Diğer Platform</span>
                    <span className="text-xs font-mono text-muted-foreground">%26</span>
                  </div>
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          {formData.channel === "other" && (
            <div>
              <Label htmlFor="channelNote">Platform Adı *</Label>
              <Input
                id="channelNote"
                type="text"
                value={formData.channelNote}
                onChange={(e) => setFormData({ ...formData, channelNote: e.target.value })}
                placeholder="Örn: Yemeksepeti, Migros..."
                required
                disabled={isSubmitting}
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="platformPrice">Platform Fiyatı (TL)</Label>
              <Input
                id="platformPrice"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                value={formData.platformPrice}
                onChange={(e) => handlePlatformPriceChange(e.target.value)}
                placeholder="0.00"
                required
                disabled={isSubmitting}
              />
              <p className="text-xs text-muted-foreground mt-1">
                Müşterinin ödediği tutar
              </p>
            </div>

            <div>
              <Label htmlFor="customPrice">Net Gelir (TL) *</Label>
              <Input
                id="customPrice"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                value={formData.customPrice}
                onChange={(e) => setFormData({ ...formData, customPrice: e.target.value })}
                placeholder="0.00"
                required
                disabled={isSubmitting}
              />
              <p className="text-xs text-muted-foreground mt-1">
                Kasaya girecek tutar (%{Math.round(getNetRate(formData.channel) * 100)})
              </p>
            </div>
          </div>

          {/* Preview */}
          <div className="p-4 bg-muted rounded-lg border border-border">
            <p className="text-sm text-muted-foreground mb-2">İşlem Özeti:</p>
            <div className="space-y-1 text-sm">
              <div className="flex justify-between">
                <span>Platform:</span>
                <span className="font-semibold">
                  {formData.channel === "getir" && "Getir"}
                  {formData.channel === "trendyol" && "Trendyol"}
                  {formData.channel === "yemeksepeti" && "Yemeksepeti"}
                  {formData.channel === "other" && (formData.channelNote || "Diğer")}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Satış Fiyatı:</span>
                <span className="font-semibold text-primary">
                  ₺{parseFloat(formData.customPrice || "0").toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-border text-xs text-muted-foreground">
                <span>Ödeme Tipi:</span>
                <span>Kredi Kartı / İnternet</span>
              </div>
            </div>
          </div>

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
                "Satışı Kaydet"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
