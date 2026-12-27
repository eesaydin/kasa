"use client"

import { useDeferredValue, useMemo, useState } from "react"
import { ArrowRight, Package, Search, X } from "lucide-react"
import { ProductPreview } from "@/components/image-preview"
import { ProductImage } from "@/components/product-image"
import type { OnlineOrderLine } from "@/lib/online-orders/core"
import type { ProductSuggestion } from "@/lib/search/suggest"
import { formatCurrency, formatNumber } from "@/lib/utils/number-format"
import type { Product } from "@/types"

const TOP_COUNT = 3
const LIST_LIMIT = 40

export interface LineChoice {
  productId: string
  quantity: string
}

export type Suggester = (name: string, barcode?: string | null) => ProductSuggestion<Product>[]

const stockText = (product: Product) => `Stok ${formatNumber(product.stock, product.unit === "kg" ? 2 : 0)} ${product.unit}`

function matchLabel({ matchKind, score }: ProductSuggestion<Product>) {
  if (matchKind === "barcode") return { text: "Barkod aynı", className: "bg-emerald-50 text-emerald-700 border-emerald-100" }
  if (score >= 0.7) return { text: "Çok benzer", className: "bg-blue-50 text-blue-700 border-blue-100" }
  return { text: "Kısmen benzer", className: "bg-zinc-50 text-zinc-600 border-zinc-200" }
}

function Thumbnail({ product }: { product: Product }) {
  return (
    <ProductImage
      product={product}
      className="h-10 w-10 flex-shrink-0 rounded-lg border border-zinc-200 bg-zinc-100"
      overlaySize="sm"
      fallback={<div className="flex h-full w-full items-center justify-center"><Package className="h-4 w-4 text-zinc-300" /></div>}
    />
  )
}

function ProductPicker({ line, suggest, onSelect }: { line: OnlineOrderLine; suggest: Suggester; onSelect: (product: Product) => void }) {
  const [search, setSearch] = useState("")
  const [showAll, setShowAll] = useState(false)
  const query = useDeferredValue(search.trim())
  const suggestions = useMemo(() => suggest(line.name, line.barcode), [suggest, line.name, line.barcode])
  const results = useMemo(
    () => (query ? suggest(query).slice(0, LIST_LIMIT) : suggestions.slice(0, showAll ? LIST_LIMIT : TOP_COUNT)),
    [query, suggest, suggestions, showAll]
  )
  const moreCount = query || showAll ? 0 : Math.min(suggestions.length, LIST_LIMIT) - results.length

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
        <input
          type="text"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Ürün adı veya barkod ara"
          aria-label={`${line.name} için ürün ara`}
          className="h-10 w-full rounded-lg border border-zinc-200 bg-white pl-9 pr-10 text-[16px] text-zinc-700 transition-all placeholder:text-zinc-400 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 sm:h-9 sm:text-[13px]"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch("")}
            aria-label="Aramayı temizle"
            className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {results.length > 0 ? (
        <div className="max-h-[320px] divide-y divide-zinc-100 overflow-y-auto rounded-lg border border-zinc-200 bg-white">
          {results.map((suggestion) => {
            const { product } = suggestion
            const label = matchLabel(suggestion)
            return (
              <ProductPreview key={product.id} product={product}>
                <button
                  type="button"
                  onClick={() => onSelect(product)}
                  className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-zinc-50 focus-visible:bg-blue-50/60 focus-visible:outline-none"
                >
                  <Thumbnail product={product} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium leading-snug text-zinc-900">{product.name}</span>
                    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-zinc-500">
                      {!query && <span className={`rounded-full border px-2 py-px text-[11px] font-medium ${label.className}`}>{label.text}</span>}
                      <span className={product.stock <= 0 ? "text-red-600" : ""}>{stockText(product)}</span>
                    </span>
                  </span>
                  <span className="flex-shrink-0 text-[13px] font-medium tabular-nums text-zinc-700">{formatCurrency(product.salePrice)}</span>
                </button>
              </ProductPreview>
            )
          })}
        </div>
      ) : (
        <p className="py-1 text-[13px] text-zinc-500">{query ? "Sonuç yok. Daha az veya farklı bir kelime deneyin." : "Benzer ürün bulunamadı, yukarıdan arayın."}</p>
      )}
      {moreCount > 0 && (
        <button type="button" onClick={() => setShowAll(true)} className="text-[12px] font-medium text-blue-600 hover:text-blue-700">
          Diğer {moreCount} benzer ürünü göster
        </button>
      )}
    </div>
  )
}

export function OrderLine({
  line,
  product,
  choice,
  stockShort,
  suggest,
  onSelect,
  onQuantityChange,
}: {
  line: OnlineOrderLine
  product: Product | undefined
  choice: LineChoice | undefined
  stockShort: boolean
  suggest: Suggester
  onSelect: (product: Product) => void
  onQuantityChange: (quantity: string) => void
}) {
  const [changing, setChanging] = useState(false)
  const picking = changing || !product

  return (
    <div className="py-5 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[14px] font-medium leading-snug text-zinc-900">{line.name}</p>
          <p className="mt-1 text-[12px] text-zinc-500">
            {line.weightKg === null ? `${line.itemCount} adet` : `${line.itemCount} × ${formatNumber(line.weightKg, 2)} kg`}
            {/* Barkodsuz ürünler içeride "ad:" ile tanınır, ekranda gösterilmez. */}
            {!line.barcode.startsWith("ad:") && <span className="font-mono"> · {line.barcode}</span>}
          </p>
        </div>
        <span className="flex-shrink-0 text-[14px] font-semibold tabular-nums text-zinc-900">{formatCurrency(line.gross)}</span>
      </div>

      <div className="mt-3">
        {picking ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3">
            <div className="mb-2 flex items-center justify-between gap-3">
              <p className="text-[12px] font-medium text-amber-800">Paneldeki hangi ürün?</p>
              {product && (
                <button type="button" onClick={() => setChanging(false)} className="text-[12px] font-medium text-zinc-500 hover:text-zinc-900">Vazgeç</button>
              )}
            </div>
            <ProductPicker line={line} suggest={suggest} onSelect={(selected) => { onSelect(selected); setChanging(false) }} />
          </div>
        ) : (
          <div className={`rounded-xl border bg-zinc-50/60 p-3 ${stockShort ? "border-red-200" : "border-zinc-200"}`}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <ArrowRight className="hidden h-3.5 w-3.5 flex-shrink-0 text-zinc-400 sm:block" />
              <ProductPreview product={product}>
                <div className="flex min-w-0 flex-1 basis-[200px] items-center gap-3">
                  <Thumbnail product={product} />
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium leading-snug text-zinc-900">{product.name}</p>
                    <p className="mt-0.5 text-[12px] text-zinc-500">
                      {stockText(product)}
                      {" · "}
                      <button type="button" onClick={() => setChanging(true)} className="font-medium text-blue-600 hover:text-blue-700">Değiştir</button>
                    </p>
                  </div>
                </div>
              </ProductPreview>
              <label className="flex items-center gap-2 text-[12px] text-zinc-500">
                Düşülecek
                <span className="relative">
                  <input
                    inputMode="decimal"
                    value={choice?.quantity ?? ""}
                    onChange={(event) => onQuantityChange(event.target.value)}
                    aria-label={`${product.name} stoktan düşülecek miktar`}
                    className="h-9 w-[96px] rounded-lg border border-zinc-200 bg-white pl-3 pr-10 text-[16px] tabular-nums text-zinc-900 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 sm:text-[13px]"
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12px] text-zinc-400">{product.unit}</span>
                </span>
              </label>
            </div>
            {stockShort && <p className="mt-2 text-[12px] text-red-600">Stok yetersiz. Önce ürünün stoğunu düzeltin veya miktarı değiştirin.</p>}
          </div>
        )}
      </div>
    </div>
  )
}
