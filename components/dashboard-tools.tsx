"use client"

import { useEffect, useState } from "react"
import {
  ArrowDownRight,
  ArrowUpRight,
  Calculator,
  TrendingUp,
} from "lucide-react"
import { formatCurrency } from "@/lib/utils/number-format"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"

type PricingMode = "markup" | "margin"
type PricingDriver = "rate" | "price"

interface PricingFields {
  cost: string
  rate: string
  price: string
}

interface DashboardDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

function parseInputNumber(value: string): number | null {
  const normalized = value.replace(",", ".").trim()
  if (!normalized) return null

  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : null
}

function formatInputNumber(value: number): string {
  if (!Number.isFinite(value)) return ""

  return value
    .toFixed(2)
    .replace(/\.00$/, "")
    .replace(/(\.\d)0$/, "$1")
}

function calculatePriceFromRate(cost: number, rate: number, mode: PricingMode): number | null {
  if (cost < 0) return null

  if (mode === "markup") {
    return cost * (1 + rate / 100)
  }

  if (rate >= 100) return null

  return cost / (1 - rate / 100)
}

function calculateRateFromPrice(cost: number, price: number, mode: PricingMode): number | null {
  if (cost < 0 || price <= 0) return null

  if (mode === "markup") {
    return cost === 0 ? null : ((price - cost) / cost) * 100
  }

  return ((price - cost) / price) * 100
}

function calculateCostFromRateAndPrice(rate: number, price: number, mode: PricingMode): number | null {
  if (price < 0) return null

  if (mode === "markup") {
    const divisor = 1 + rate / 100
    return divisor === 0 ? null : price / divisor
  }

  if (rate >= 100) return null

  return price * (1 - rate / 100)
}

function recalculatePricingFields(fields: PricingFields, driver: PricingDriver, mode: PricingMode): PricingFields {
  const cost = parseInputNumber(fields.cost)
  const rate = parseInputNumber(fields.rate)
  const price = parseInputNumber(fields.price)
  const next = { ...fields }

  if (driver === "rate") {
    if (cost !== null && rate !== null) {
      const calculatedPrice = calculatePriceFromRate(cost, rate, mode)
      next.price = calculatedPrice === null ? "" : formatInputNumber(calculatedPrice)
      return next
    }

    if (price !== null && rate !== null) {
      const calculatedCost = calculateCostFromRateAndPrice(rate, price, mode)
      next.cost = calculatedCost === null ? "" : formatInputNumber(calculatedCost)
      return next
    }

    return next
  }

  if (cost !== null && price !== null) {
    const calculatedRate = calculateRateFromPrice(cost, price, mode)
    next.rate = calculatedRate === null ? "" : formatInputNumber(calculatedRate)
    return next
  }

  if (price !== null && rate !== null) {
    const calculatedCost = calculateCostFromRateAndPrice(rate, price, mode)
    next.cost = calculatedCost === null ? "" : formatInputNumber(calculatedCost)
    return next
  }

  return next
}

export function DashboardPriceToolDialog({ open, onOpenChange }: DashboardDialogProps) {
  const [mode, setMode] = useState<PricingMode>("margin")
  const [driver, setDriver] = useState<PricingDriver>("rate")
  const [fields, setFields] = useState<PricingFields>({
    cost: "",
    rate: "",
    price: "",
  })

  useEffect(() => {
    if (open) {
      setMode("margin")
    }
  }, [open])

  useEffect(() => {
    setFields((current) => recalculatePricingFields(current, driver, mode))
  }, [driver, mode])

  const cost = parseInputNumber(fields.cost)
  const rate = parseInputNumber(fields.rate)
  const price = parseInputNumber(fields.price)

  const unitProfit = cost !== null && price !== null ? price - cost : null
  const derivedRate = cost !== null && price !== null ? calculateRateFromPrice(cost, price, mode) : null
  const error =
    mode === "margin" && rate !== null && rate >= 100
      ? "Kar marjı %100 veya üzeri olamaz."
      : mode === "markup" && rate !== null && rate <= -100
        ? "Markup % -100 veya altında olamaz."
        : null

  const handleCostChange = (value: string) => {
    setFields((current) => {
      const next = { ...current, cost: value }
      return value.trim() ? recalculatePricingFields(next, driver, mode) : next
    })
  }

  const handleRateChange = (value: string) => {
    setDriver("rate")
    setFields((current) => {
      const next = { ...current, rate: value }
      return value.trim() ? recalculatePricingFields(next, "rate", mode) : next
    })
  }

  const handlePriceChange = (value: string) => {
    setDriver("price")
    setFields((current) => {
      const next = { ...current, price: value }
      return value.trim() ? recalculatePricingFields(next, "price", mode) : next
    })
  }

  const rateLabel = mode === "markup" ? "Markup %" : "Kar Marjı %"
  const helperText =
    driver === "rate"
      ? "Şu an yüzde alanı sürücü alan olarak çalışıyor. Maliyet değişirse satış fiyatı yeniden hesaplanır."
      : "Şu an satış fiyatı sürücü alan olarak çalışıyor. Maliyet değişirse yüzde yeniden hesaplanır."

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Marj Motoru</DialogTitle>
          <DialogDescription>
            Maliyet, yüzde ve satış fiyatı arasında iki yönlü hesap yap; ister markup ister kar marjı üzerinden çalış.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <Card className="gap-0 border-zinc-200">
            <CardHeader className="border-b border-zinc-200 pb-4">
              <CardTitle className="text-base">Hesap Türü</CardTitle>
              <CardDescription>Markup ve kar marjı farklı formüller kullanır.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 py-5">
              <Tabs value={mode} onValueChange={(value) => setMode(value as PricingMode)} className="gap-0">
                <TabsList className="w-full justify-start">
                  <TabsTrigger value="markup" className="flex-1">
                    Markup
                  </TabsTrigger>
                  <TabsTrigger value="margin" className="flex-1">
                    Kar Marjı
                  </TabsTrigger>
                </TabsList>
              </Tabs>

              <div className="grid gap-3 md:grid-cols-3">
                <div className="space-y-2">
                  <Label htmlFor="pricing-cost">Maliyet</Label>
                  <Input
                    id="pricing-cost"
                    inputMode="decimal"
                    value={fields.cost}
                    placeholder="100"
                    onChange={(event) => handleCostChange(event.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="pricing-rate">{rateLabel}</Label>
                  <Input
                    id="pricing-rate"
                    inputMode="decimal"
                    value={fields.rate}
                    placeholder="20"
                    onChange={(event) => handleRateChange(event.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="pricing-price">Satış Fiyatı</Label>
                  <Input
                    id="pricing-price"
                    inputMode="decimal"
                    value={fields.price}
                    placeholder={mode === "markup" ? "120" : "125"}
                    onChange={(event) => handlePriceChange(event.target.value)}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-sm text-zinc-600 md:flex-row md:items-center md:justify-between">
                <div>{helperText}</div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setDriver("rate")
                    setFields({ cost: "", rate: "", price: "" })
                  }}
                >
                  Temizle
                </Button>
              </div>

              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {error}
                </div>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-4 md:grid-cols-3">
            <Card className="gap-0 border-zinc-200">
              <CardContent className="py-5">
                <div className="flex items-center gap-2 text-sm text-zinc-500">
                  <Calculator className="h-4 w-4" />
                  Hedef Fiyat
                </div>
                <div className="mt-3 text-3xl font-semibold tracking-tight text-zinc-900">
                  {price !== null ? formatCurrency(price) : "--"}
                </div>
              </CardContent>
            </Card>

            <Card className="gap-0 border-zinc-200">
              <CardContent className="py-5">
                <div className="flex items-center gap-2 text-sm text-zinc-500">
                  {unitProfit !== null && unitProfit >= 0 ? (
                    <ArrowUpRight className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <ArrowDownRight className="h-4 w-4 text-rose-600" />
                  )}
                  Birim Kar
                </div>
                <div className={cn("mt-3 text-3xl font-semibold tracking-tight", unitProfit !== null && unitProfit >= 0 ? "text-zinc-900" : "text-rose-600")}>
                  {unitProfit !== null ? formatCurrency(unitProfit) : "--"}
                </div>
              </CardContent>
            </Card>

            <Card className="gap-0 border-zinc-200">
              <CardContent className="py-5">
                <div className="flex items-center gap-2 text-sm text-zinc-500">
                  <TrendingUp className="h-4 w-4" />
                  {rateLabel}
                </div>
                <div className="mt-3 text-3xl font-semibold tracking-tight text-zinc-900">
                  {derivedRate !== null ? `%${formatInputNumber(derivedRate)}` : rate !== null ? `%${formatInputNumber(rate)}` : "--"}
                </div>
              </CardContent>
            </Card>
          </div>

          <Card className="gap-0 border-zinc-200">
            <CardHeader className="border-b border-zinc-200 pb-4">
              <CardTitle className="text-base">Formül Özeti</CardTitle>
              <CardDescription>Seçtiğin moda göre kullanılan mantık.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 py-5 text-sm text-zinc-600">
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3">
                {mode === "markup"
                  ? "Markup = (Satış Fiyatı - Maliyet) / Maliyet x 100"
                  : "Kar Marjı = (Satış Fiyatı - Maliyet) / Satış Fiyatı x 100"}
              </div>
              <div className="rounded-xl border border-zinc-200 px-4 py-3 text-zinc-700">
                İpucu: Yüzde alanını değiştirirsen fiyat, fiyat alanını değiştirirsen yüzde buna göre yeniden kurulur.
              </div>
            </CardContent>
          </Card>
        </div>
      </DialogContent>
    </Dialog>
  )
}
