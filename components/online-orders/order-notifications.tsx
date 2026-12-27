"use client"

import { useState } from "react"
import { format } from "date-fns"
import { AlertTriangle, ChevronRight, ChevronUp, ShoppingBag } from "lucide-react"
import { PLATFORM_STYLES } from "@/components/online-orders/platform-style"
import { useOnlineOrders } from "@/contexts/online-orders-context"
import { useIsMobile } from "@/hooks/use-mobile"
import type { OnlineOrder } from "@/lib/online-orders/core"
import { PLATFORMS } from "@/lib/online-orders/platforms"
import { formatCurrency } from "@/lib/utils/number-format"

const VISIBLE_COUNT = 3
const VISIBLE_COUNT_MOBILE = 1

function OrderCard({ order, onOpen }: { order: OnlineOrder; onOpen: () => void }) {
  const notice = !!order.notice
  const { shortLabel } = PLATFORMS[order.platform]
  const style = PLATFORM_STYLES[order.platform]
  const summary = [
    order.customerName,
    format(new Date(order.orderedAt), "HH:mm"),
    `${order.lines.length} ürün`,
  ].filter(Boolean).join(" · ")

  return (
    <button
      type="button"
      onClick={onOpen}
      className="group pointer-events-auto flex w-full items-center gap-3 rounded-xl border border-zinc-200 bg-white p-3 text-left shadow-lg shadow-zinc-900/5 transition-all animate-in fade-in-0 slide-in-from-right-4 hover:border-zinc-300 hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
    >
      <span
        className={`relative flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg border ${
          notice ? "border-amber-100 bg-amber-50 text-amber-600" : style.icon
        }`}
      >
        {notice ? <AlertTriangle className="h-4 w-4" /> : <ShoppingBag className="h-4 w-4" />}
        {!notice && (
          <span className="absolute -right-1 -top-1 flex h-2.5 w-2.5">
            <span className={`absolute inline-flex h-full w-full rounded-full opacity-60 motion-safe:animate-ping ${style.ping}`} />
            <span className={`relative inline-flex h-2.5 w-2.5 rounded-full border-2 border-white ${style.dot}`} />
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3">
          <span className="truncate text-[13px] font-semibold text-zinc-900">
            {notice ? `${shortLabel}: kontrol edin` : `Yeni ${shortLabel} siparişi`}
          </span>
          <span className="flex-shrink-0 text-[13px] font-semibold tabular-nums text-zinc-900">{formatCurrency(order.gross)}</span>
        </span>
        <span className="mt-0.5 block truncate text-[12px] text-zinc-500">{summary}</span>
      </span>
      <ChevronRight className="h-4 w-4 flex-shrink-0 text-zinc-300 transition-colors group-hover:text-zinc-500" />
    </button>
  )
}

/** Sağ üstte, sipariş işlenene kadar duran bildirimler */
export function OrderNotifications() {
  const { orders, connectionError, openOrder, modalOpen, minimized, setMinimized } = useOnlineOrders()
  const isMobile = useIsMobile()
  const [showAll, setShowAll] = useState(false)

  if (modalOpen || minimized || (orders.length === 0 && !connectionError)) return null

  const visible = showAll ? orders : orders.slice(0, isMobile ? VISIBLE_COUNT_MOBILE : VISIBLE_COUNT)
  const hiddenCount = orders.length - visible.length
  const chip = "pointer-events-auto flex h-7 items-center gap-1 rounded-full border border-zinc-200 bg-white px-3 text-[12px] font-medium text-zinc-600 shadow-sm transition-colors hover:text-zinc-900"

  return (
    <section
      aria-label="Online sipariş bildirimleri"
      aria-live="polite"
      className="pointer-events-none fixed left-3 right-3 top-[72px] z-40 flex max-h-[calc(100dvh-88px)] flex-col gap-2 sm:left-auto sm:right-4 sm:w-[360px]"
    >
      {connectionError && (
        <div className="pointer-events-auto flex items-start gap-2 rounded-xl border border-red-200 bg-white px-3 py-2.5 text-[12px] text-red-700 shadow-lg shadow-zinc-900/5">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
          {connectionError}
        </div>
      )}
      <div className={`flex min-h-0 flex-col gap-2 ${showAll ? "pointer-events-auto overflow-y-auto" : ""}`}>
        {visible.map((order) => (
          <OrderCard key={order.id} order={order} onOpen={() => openOrder(order.id)} />
        ))}
      </div>
      <div className="flex justify-end gap-2">
        {hiddenCount > 0 && (
          <button type="button" className={chip} onClick={() => setShowAll(true)}>{hiddenCount} sipariş daha</button>
        )}
        <button type="button" className={chip} onClick={() => { setShowAll(false); setMinimized(true) }}>
          <ChevronUp className="h-3 w-3" />
          Küçült
        </button>
      </div>
    </section>
  )
}

/** Bildirimler küçültülünce ve kasada üst çubukta duran düğme */
export function MinimizedOrdersButton() {
  const { orders, connectionError, minimized, openOrder, setMinimized } = useOnlineOrders()
  if (!minimized || (orders.length === 0 && !connectionError)) return null

  return (
    <button
      type="button"
      onClick={() => (orders.length === 1 ? openOrder(orders[0].id) : setMinimized(false))}
      aria-label={`${orders.length} online sipariş bekliyor, göster`}
      className="flex h-9 flex-shrink-0 items-center gap-2 rounded-lg border border-orange-200 bg-orange-50 px-3 text-[13px] font-medium text-orange-700 transition-colors hover:bg-orange-100"
    >
      <span className="relative flex h-2 w-2">
        <span className="absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-60 motion-safe:animate-ping" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-orange-500" />
      </span>
      <span className="hidden sm:inline">Online sipariş</span>
      <ShoppingBag className="h-3.5 w-3.5 sm:hidden" />
      <span className="font-semibold tabular-nums">{orders.length || "!"}</span>
    </button>
  )
}
