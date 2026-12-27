"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"
import { ListingPicker } from "@/components/online-listings/listing-picker"
import { PLATFORM_STYLES } from "@/components/online-orders/platform-style"
import { Switch } from "@/components/ui/switch"
import { useOnlineListings } from "@/hooks/use-online-listings"
import type { ListingState } from "@/lib/online-listings/core"
import { PLATFORMS, type OnlinePlatform } from "@/lib/online-orders/platforms"

export interface ListedProduct {
  id: string
  name: string
}

export const LINK_BUTTON = "text-[12px] font-medium text-blue-600 transition-colors hover:text-blue-700"

export function describeListing(state: ListingState | undefined, busy: boolean): string {
  if (!state) return "Kontrol ediliyor"
  if (busy) return "Değiştiriliyor"
  if (state.status === "error") return state.error
  if (state.status === "notSold") return "Bu platformda satılmıyor"
  if (state.status === "unmatched") return "Eşleşen ürün bulunamadı"
  if (state.pending) return state.onSale ? "Açılıyor, birkaç dakika sürebilir" : "Kapatılıyor, birkaç dakika sürebilir"
  if (state.blocked) return `Açılamaz: ${state.blocked}`
  if (state.onSale && state.open < state.titles.length) return `${state.titles.length} çeşidin ${state.open} tanesi satışta`
  return state.onSale ? "Satışta" : "Satışa kapalı"
}

/** Çeşitlerden bir kısmı kapalı ama açılabilir durumda */
export const canOpenRest = (state: ListingState | undefined) =>
  state?.status === "matched" && state.onSale && !state.pending && state.openable > 0

export function ListingSwitch({ checked, disabled, label, onChange }: {
  checked: boolean
  disabled?: boolean
  label: string
  onChange: (onSale: boolean) => void
}) {
  return (
    <Switch
      checked={checked}
      disabled={disabled}
      onCheckedChange={onChange}
      aria-label={label}
      className="h-6 w-11 flex-shrink-0 data-[state=checked]:bg-emerald-600 data-[state=unchecked]:bg-zinc-300 [&>span]:size-5"
    />
  )
}

function PlatformRow({ product, platform, state, busy, error, onChange, onRetry, onLinked }: {
  product: ListedProduct
  platform: OnlinePlatform
  state: ListingState | undefined
  busy: boolean
  error: string | null
  onChange: (onSale: boolean) => void
  onRetry: () => void
  onLinked: (state: ListingState) => void
}) {
  const [picking, setPicking] = useState(false)
  const title = state?.status === "matched" ? state.titles.join(", ") : null

  return (
    <div>
      <div className="flex min-h-[52px] items-center gap-3 py-2">
        <span className={`h-2 w-2 flex-shrink-0 rounded-full ${PLATFORM_STYLES[platform].dot}`} />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium text-zinc-900">{PLATFORMS[platform].label}</p>
          <p className="text-[12px] text-zinc-500">{describeListing(state, busy)}</p>
          {title && (
            <p className="truncate text-[12px] text-zinc-400" title={title}>{title}</p>
          )}
        </div>
        {canOpenRest(state) && !picking && !busy && (
          <button type="button" onClick={() => onChange(true)} className={LINK_BUTTON}>Kalanı aç</button>
        )}
        {(state?.status === "matched" || state?.status === "notSold") && !picking && (
          <button type="button" onClick={() => setPicking(true)} disabled={busy} className="text-[12px] font-medium text-zinc-400 transition-colors hover:text-zinc-700">Değiştir</button>
        )}
        {!state || busy ? (
          <Loader2 className="h-4 w-4 flex-shrink-0 animate-spin text-zinc-400" />
        ) : state.status === "matched" ? (
          <ListingSwitch checked={state.onSale} disabled={!!state.blocked} label={`${product.name}, ${PLATFORMS[platform].label} satışı`} onChange={onChange} />
        ) : state.status === "unmatched" && !picking ? (
          <button type="button" onClick={() => setPicking(true)} className={LINK_BUTTON}>Eşleştir</button>
        ) : state.status === "error" ? (
          <button type="button" onClick={onRetry} className={LINK_BUTTON}>Tekrar dene</button>
        ) : null}
      </div>
      {error && <p role="alert" className="pb-2 pl-5 text-[12px] text-red-600">{error}</p>}
      {picking && (
        <ListingPicker
          productId={product.id}
          platform={platform}
          onCancel={() => setPicking(false)}
          onLinked={(linked) => {
            onLinked(linked)
            setPicking(false)
          }}
        />
      )}
    </div>
  )
}

/** Ürünlerin her platformdaki satışını açıp kapatan anahtarlar */
export function ListingSwitches({ products, showNames = true }: { products: ListedProduct[]; showNames?: boolean }) {
  const { listings, platforms, change, onLinked, retry, isBusy, anyBusy, errorOf } = useOnlineListings(products.map((product) => product.id))

  if (platforms.length === 0) return <p className="text-[13px] text-zinc-500">Bağlı online satış platformu yok.</p>

  const idsToChange = (platform: OnlinePlatform, onSale: boolean) =>
    products.filter(({ id }) => {
      const state = listings[id]?.[platform]
      return state?.status === "matched" && (onSale ? state.openable > 0 : state.onSale)
    }).map(({ id }) => id)
  const countFor = (onSale: boolean) => platforms.reduce((sum, platform) => sum + idsToChange(platform, onSale).length, 0)
  const changeAll = (onSale: boolean) =>
    platforms.forEach((platform) => {
      const ids = idsToChange(platform, onSale)
      if (ids.length > 0) change(platform, ids, onSale)
    })
  const allButton = "h-8 rounded-lg border border-zinc-200 bg-white px-3 text-[12px] font-medium text-zinc-700 shadow-sm transition-colors hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40"

  return (
    <div>
      <div className="mb-3 flex gap-2">
        <button type="button" className={allButton} disabled={anyBusy || countFor(false) === 0} onClick={() => changeAll(false)}>Hepsini kapat</button>
        <button type="button" className={allButton} disabled={anyBusy || countFor(true) === 0} onClick={() => changeAll(true)}>Hepsini aç</button>
      </div>
      <div className={showNames ? "space-y-5" : ""}>
        {products.map((product) => (
          <div key={product.id}>
            {showNames && <p className="mb-1 text-[14px] font-semibold leading-snug text-zinc-900">{product.name}</p>}
            <div className="divide-y divide-zinc-100">
              {platforms.map((platform) => (
                <PlatformRow
                  key={platform}
                  product={product}
                  platform={platform}
                  state={listings[product.id]?.[platform]}
                  busy={isBusy(product.id, platform)}
                  error={errorOf(product.id, platform)}
                  onChange={(onSale) => change(platform, [product.id], onSale)}
                  onRetry={() => retry(platform)}
                  onLinked={(state) => onLinked(platform, product.id, state)}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
