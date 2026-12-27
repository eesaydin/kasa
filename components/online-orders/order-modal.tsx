"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { format } from "date-fns"
import { tr } from "date-fns/locale"
import { AlertTriangle, Globe, Loader2, X } from "lucide-react"
import type { ListedProduct } from "@/components/online-listings/listing-switches"
import { OrderLine, type LineChoice } from "@/components/online-orders/order-line"
import { PLATFORM_STYLES } from "@/components/online-orders/platform-style"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { ProductsProvider, useProductsContext } from "@/contexts/products-context"
import { formatDecimal, initialAmounts, parseDecimal, updateAmounts, type AmountField } from "@/lib/online-orders/amounts"
import { resolveQuantity, type OnlineOrder, type OnlineOrderLine } from "@/lib/online-orders/core"
import { PLATFORMS } from "@/lib/online-orders/platforms"
import { createProductSuggester } from "@/lib/search/suggest"
import { getCommissionRate } from "@/lib/utils/commission"
import { formatCurrency } from "@/lib/utils/number-format"
import type { Product } from "@/types"

const OUTLINE_BUTTON = "h-10 text-[13px] font-medium bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-50 shadow-sm rounded-lg"
const PRIMARY_BUTTON = "h-10 gap-2 px-5 text-[13px] font-medium bg-zinc-900 text-white hover:bg-zinc-800 shadow-sm rounded-lg"

const NOTICE_BOX = "rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-800"

interface OrderModalProps {
  order: OnlineOrder
  onClose: () => void
  /** depleted: onayla birlikte stoğu biten ürünler */
  onAction: (body: Record<string, unknown>, depleted?: ListedProduct[]) => Promise<void>
}

function choiceFor(line: OnlineOrderLine, product: Product, quantity = resolveQuantity(line, product)): LineChoice {
  return { productId: product.id, quantity: quantity === null ? "" : formatDecimal(quantity, 3) }
}

function AmountInput({ label, suffix, value, disabled, onChange }: {
  label: string
  suffix: string
  value: string
  disabled?: boolean
  onChange: (value: string) => void
}) {
  return (
    <label className="block min-w-0 text-[12px] font-medium text-zinc-500">
      {label}
      <span className="relative mt-1 block">
        <input
          inputMode="decimal"
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          className="h-10 w-full rounded-lg border border-zinc-200 bg-white pl-3 pr-8 text-[16px] font-medium tabular-nums text-zinc-900 transition-all focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-zinc-50 sm:text-[14px]"
        />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-zinc-400">{suffix}</span>
      </span>
    </label>
  )
}

function useOrderAction(onAction: OrderModalProps["onAction"]) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run: OrderModalProps["onAction"] = async (body, depleted) => {
    setBusy(true)
    setError(null)
    try {
      // Başarılı olunca modal kapanır.
      await onAction(body, depleted)
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "İşlem yapılamadı")
      setBusy(false)
    }
  }
  return { busy, error, run }
}

function ErrorLine({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <p role="alert" className="flex items-start gap-2 text-[13px] text-red-600">
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
      {message}
    </p>
  )
}

/** Satışa eklenmiş ama sonradan iade edilmiş veya değişmiş sipariş */
function NoticeContent({ order, onClose, onAction }: OrderModalProps) {
  const { busy, error, run } = useOrderAction(onAction)
  return (
    <div className="space-y-5 overflow-y-auto p-5 sm:p-6">
      <p className={NOTICE_BOX}>{order.notice}</p>
      <ul className="divide-y divide-zinc-100">
        {order.lines.map((line, index) => (
          <li key={index} className="flex justify-between gap-4 py-3 text-[13px] text-zinc-700">
            <span>{line.itemCount} × {line.name}</span>
            <span className="flex-shrink-0 font-medium tabular-nums">{formatCurrency(line.gross)}</span>
          </li>
        ))}
      </ul>
      <ErrorLine message={error} />
      <div className="flex justify-end gap-2">
        {order.saleId && <Button asChild variant="outline" className={OUTLINE_BUTTON}><Link href={`/refund/${order.saleId}`} onClick={onClose}>Satışı aç</Link></Button>}
        <Button onClick={() => run({ action: "acknowledge" })} disabled={busy} className={PRIMARY_BUTTON}>Kontrol ettim</Button>
      </div>
    </div>
  )
}

function ApprovalContent({ order, onAction }: Omit<OrderModalProps, "onClose">) {
  const { products, loading } = useProductsContext()
  const { busy, error, run } = useOrderAction(onAction)
  const [choices, setChoices] = useState<Record<number, LineChoice>>({})
  const [amounts, setAmounts] = useState(() => initialAmounts(order.gross, getCommissionRate(order.platform)))
  const [confirmingDismiss, setConfirmingDismiss] = useState(false)

  const productById = useMemo(() => new Map(products.map((product) => [product.id, product])), [products])
  const suggest = useMemo(() => createProductSuggester(products), [products])

  // Sunucunun bulduğu ürün, yoksa barkodu birebir tutan tek ürün hazır seçili gelir.
  const defaults = useMemo(
    () =>
      order.lines.map((line, index): LineChoice | undefined => {
        const match = order.matches[index]
        const matched = match && productById.get(match.productId)
        if (matched) return choiceFor(line, matched, match.quantity)
        const exact = suggest(line.name, line.barcode).filter((suggestion) => suggestion.matchKind === "barcode")
        return exact.length === 1 ? choiceFor(line, exact[0].product) : undefined
      }),
    [order, productById, suggest]
  )

  const lines = order.lines.map((line, index) => {
    const choice = choices[index] ?? defaults[index]
    return { line, choice, product: choice && productById.get(choice.productId), quantity: parseDecimal(choice?.quantity ?? "") }
  })
  const usage = new Map<string, number>()
  lines.forEach(({ product, quantity }) => {
    if (product && quantity > 0) usage.set(product.id, (usage.get(product.id) ?? 0) + quantity)
  })
  const isShort = (product: Product | undefined) => !!product && (usage.get(product.id) ?? 0) > product.stock + 0.0001

  const net = parseDecimal(amounts.net)
  const netValid = net > 0 && (order.gross <= 0 || net <= order.gross)
  const unmatched = lines.filter(({ product }) => !product).length
  const blocker = loading
    ? "Ürünler yükleniyor"
    : unmatched > 0
      ? `${unmatched} ürün için eşleşme seçin`
      : lines.some(({ quantity }) => !(quantity > 0))
        ? "Düşülecek miktarı yazın"
        : lines.some(({ product }) => isShort(product))
          ? "Stok yetersiz"
          : !netValid
            ? "Kasaya girecek tutarı kontrol edin"
            : null

  const changeAmount = (field: AmountField) => (value: string) =>
    setAmounts((current) => updateAmounts(current, order.gross, field, value))

  const approve = () =>
    run(
      {
        action: "approve",
        contentKey: order.contentKey,
        net,
        lines: lines.map(({ product, quantity }) => ({ productId: product!.id, quantity })),
      },
      Array.from(usage).flatMap(([id, quantity]) => {
        const product = productById.get(id)!
        return product.stock > 0 && product.stock - quantity <= 0.0001 ? [{ id, name: product.name }] : []
      })
    )

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:overflow-hidden">
        <section className="p-5 sm:p-6 lg:overflow-y-auto">
          {order.notice && <p className={`mb-5 ${NOTICE_BOX}`}>{order.notice}</p>}
          <h3 className="mb-4 text-[15px] font-semibold text-zinc-900">Ürünler</h3>
          {loading ? (
            <Loader2 className="mx-auto my-12 h-5 w-5 animate-spin text-zinc-400" />
          ) : (
            <div className="divide-y divide-zinc-100">
              {lines.map(({ line, choice, product }, index) => (
                <OrderLine
                  key={index}
                  line={line}
                  product={product}
                  choice={choice}
                  stockShort={isShort(product)}
                  suggest={suggest}
                  onSelect={(selected) => setChoices((current) => ({ ...current, [index]: choiceFor(line, selected) }))}
                  onQuantityChange={(quantity) => product && setChoices((current) => ({ ...current, [index]: { productId: product.id, quantity } }))}
                />
              ))}
            </div>
          )}
        </section>

        <section className="border-t border-zinc-200 bg-zinc-50/60 p-5 sm:p-6 lg:overflow-y-auto lg:border-l lg:border-t-0">
          <h3 className="mb-4 text-[15px] font-semibold text-zinc-900">Tutar</h3>
          <div className="flex items-baseline justify-between">
            <span className="text-[13px] text-zinc-500">Platform tutarı</span>
            <span className="text-[14px] font-medium tabular-nums text-zinc-900">{formatCurrency(order.gross)}</span>
          </div>
          {order.customerPaid !== null && (
            <p className="mt-2 text-[12px] leading-relaxed text-zinc-500">
              Siparişte ayrıca indirim var; müşteri {formatCurrency(order.customerPaid)} ödedi. İndirimi siz karşılıyorsanız kesintiye ekleyin.
            </p>
          )}
          <div className="mt-4 grid grid-cols-2 gap-3">
            <AmountInput label="Komisyon oranı" suffix="%" value={amounts.rate} disabled={order.gross <= 0} onChange={changeAmount("rate")} />
            <AmountInput label="Kesinti" suffix="₺" value={amounts.commission} disabled={order.gross <= 0} onChange={changeAmount("commission")} />
          </div>
          <div className="mt-3">
            <AmountInput label="Kasaya girecek" suffix="₺" value={amounts.net} onChange={changeAmount("net")} />
          </div>
          <p className="mt-3 text-[12px] leading-relaxed text-zinc-500">Birini değiştirince diğerleri kendiliğinden hesaplanır.</p>
        </section>
      </div>

      <footer className="flex-shrink-0 space-y-3 border-t border-zinc-200 bg-white px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
        <ErrorLine message={error} />
        {confirmingDismiss ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[13px] text-zinc-700">Bu sipariş satışlara eklenmeyecek ve bir daha sorulmayacak.</p>
            <div className="flex gap-2">
              <Button variant="outline" disabled={busy} onClick={() => setConfirmingDismiss(false)} className={`flex-1 sm:flex-none ${OUTLINE_BUTTON}`}>Vazgeç</Button>
              <Button disabled={busy} onClick={() => run({ action: "dismiss" })} className="h-10 flex-1 rounded-lg bg-red-600 text-[13px] font-medium text-white shadow-sm hover:bg-red-700 sm:flex-none">Evet, ekleme</Button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <button type="button" disabled={busy} onClick={() => setConfirmingDismiss(true)} className="text-[13px] font-medium text-zinc-500 transition-colors hover:text-red-600">
              Siparişi atla
            </button>
            <div className="flex items-center gap-4">
              <p className="text-right text-[12px] leading-tight text-zinc-500">
                {blocker ?? <>Kasaya girecek<span className="block text-[15px] font-semibold tabular-nums text-zinc-900">{formatCurrency(net)}</span></>}
              </p>
              <Button onClick={approve} disabled={busy || blocker !== null} className={PRIMARY_BUTTON}>
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Satışa ekle
              </Button>
            </div>
          </div>
        )}
      </footer>
    </>
  )
}

export function OrderModal({ order, onClose, onAction }: OrderModalProps) {
  const isNotice = order.state !== "pending"
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        // Yanlışlıkla dışarı dokununca yapılan seçimler kaybolmasın.
        onInteractOutside={(event) => event.preventDefault()}
        // ESC yalnızca bu pencereyi kapatsın; kasadaki "sepeti temizle" kısayoluna ulaşmasın.
        onEscapeKeyDown={(event) => event.stopPropagation()}
        className={`left-0 top-0 flex h-dvh max-h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 bg-white p-0 font-sans text-zinc-900 sm:left-1/2 sm:top-1/2 sm:h-auto sm:max-h-[88dvh] sm:w-[calc(100%-3rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:border sm:border-zinc-200 ${
          isNotice ? "sm:max-w-[520px]" : "sm:max-w-[960px]"
        }`}
      >
        <header className="flex flex-shrink-0 items-start justify-between gap-4 border-b border-zinc-200 px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <DialogTitle className="text-[20px] font-semibold leading-tight tracking-tight text-zinc-900">
                {order.customerName || `Sipariş ${order.orderNumber}`}
              </DialogTitle>
              <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${PLATFORM_STYLES[order.platform].badge}`}>
                <Globe className="h-3 w-3" />
                {PLATFORMS[order.platform].label}
              </span>
            </div>
            <DialogDescription className="mt-1 text-[13px] text-zinc-500">
              {order.customerName && <><span className="font-mono">{order.orderNumber}</span> · </>}
              {format(new Date(order.orderedAt), "d MMMM HH:mm", { locale: tr })}
            </DialogDescription>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="-mr-2 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-900"
          >
            <X className="h-4 w-4" />
          </button>
        </header>
        {isNotice ? (
          <NoticeContent order={order} onClose={onClose} onAction={onAction} />
        ) : (
          <ProductsProvider>
            <ApprovalContent order={order} onAction={onAction} />
          </ProductsProvider>
        )}
      </DialogContent>
    </Dialog>
  )
}
