"use client"

import { useEffect, useState } from "react"
import { Loader2, Package, Search } from "lucide-react"
import type { ListingCandidate, ListingState } from "@/lib/online-listings/core"
import { onlineListingsRequest } from "@/lib/online-orders/api"
import { PLATFORMS, type OnlinePlatform } from "@/lib/online-orders/platforms"
import { formatCurrency } from "@/lib/utils/number-format"

const SEARCH_DELAY_MS = 350

/** Panel ürününün platformdaki karşılığını seçtirir; seçim hatırlanır. */
export function ListingPicker({ productId, platform, onLinked, onCancel }: {
  productId: string
  platform: OnlinePlatform
  onLinked: (state: ListingState) => void
  onCancel: () => void
}) {
  const [search, setSearch] = useState("")
  const [candidates, setCandidates] = useState<ListingCandidate[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const query = search.trim()

  useEffect(() => {
    let active = true
    const timer = window.setTimeout(async () => {
      try {
        const result = await onlineListingsRequest<{ candidates: ListingCandidate[] }>({ action: "candidates", platform, productId, query })
        if (!active) return
        setCandidates(result.candidates)
        setError(null)
      } catch (requestError) {
        if (active) setError(requestError instanceof Error ? requestError.message : "Ürünler alınamadı")
      }
    }, query ? SEARCH_DELAY_MS : 0)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [platform, productId, query])

  const link = async (key: string | null) => {
    setSaving(true)
    setError(null)
    try {
      const { state } = await onlineListingsRequest<{ state: ListingState }>({ action: "link", platform, productId, key })
      onLinked(state)
    } catch (linkError) {
      setError(linkError instanceof Error ? linkError.message : "Eşleştirilemedi")
      setSaving(false)
    }
  }

  return (
    <div className="mb-3 rounded-xl border border-zinc-200 bg-zinc-50/60 p-3">
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="text-[12px] font-medium text-zinc-700">{PLATFORMS[platform].shortLabel}&apos;{platform === "trendyol" ? "da" : "nde"} hangi ürün?</p>
        <button type="button" onClick={onCancel} className="text-[12px] font-medium text-zinc-500 hover:text-zinc-900">Vazgeç</button>
      </div>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
        <input
          type="text"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Ürün adı veya barkod ara"
          aria-label={`${PLATFORMS[platform].label} ürünlerinde ara`}
          className="h-10 w-full rounded-lg border border-zinc-200 bg-white pl-9 pr-3 text-[16px] text-zinc-700 placeholder:text-zinc-400 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 sm:h-9 sm:text-[13px]"
        />
      </div>

      {error ? (
        <p role="alert" className="mt-2 text-[12px] text-red-600">{error}</p>
      ) : candidates === null ? (
        <Loader2 className="mx-auto my-6 h-4 w-4 animate-spin text-zinc-400" />
      ) : candidates.length === 0 ? (
        <p className="mt-3 text-[13px] text-zinc-500">{query ? "Sonuç yok. Daha az veya farklı bir kelime deneyin." : "Benzer ürün bulunamadı, yukarıdan arayın."}</p>
      ) : (
        <div className="mt-2 max-h-[260px] divide-y divide-zinc-100 overflow-y-auto rounded-lg border border-zinc-200 bg-white">
          {candidates.map((candidate) => (
            <button
              key={candidate.key}
              type="button"
              disabled={saving}
              onClick={() => link(candidate.key)}
              className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-zinc-50 focus-visible:bg-blue-50/60 focus-visible:outline-none disabled:opacity-60"
            >
              {candidate.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={candidate.imageUrl} alt="" loading="lazy" className="h-10 w-10 flex-shrink-0 rounded-lg border border-zinc-200 bg-white object-contain" />
              ) : (
                <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50"><Package className="h-4 w-4 text-zinc-300" /></span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-medium leading-snug text-zinc-900">{candidate.title}</span>
                <span className="mt-0.5 block text-[12px] text-zinc-500">{candidate.onSale ? "Satışta" : "Satışa kapalı"}</span>
              </span>
              {candidate.price > 0 && <span className="flex-shrink-0 text-[13px] font-medium tabular-nums text-zinc-700">{formatCurrency(candidate.price)}</span>}
            </button>
          ))}
        </div>
      )}
      <button type="button" disabled={saving} onClick={() => link(null)} className="mt-3 text-[12px] font-medium text-blue-600 hover:text-blue-700 disabled:opacity-60">
        Bu platformda satılmıyor
      </button>
    </div>
  )
}
