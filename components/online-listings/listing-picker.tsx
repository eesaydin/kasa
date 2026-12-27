"use client"

import { useDeferredValue, useMemo, useState, type ReactNode } from "react"
import { Loader2, Package, Search } from "lucide-react"
import { ImagePreview, type PreviewFact } from "@/components/image-preview"
import { Checkbox } from "@/components/ui/checkbox"
import { EnsureProducts } from "@/contexts/products-context"
import { linkListings, useListingCatalog } from "@/hooks/use-listing-catalog"
import type { CatalogListing, ListingState } from "@/lib/online-listings/core"
import type { Matcher } from "@/lib/online-listings/matching"
import { PLATFORMS, type OnlinePlatform } from "@/lib/online-orders/platforms"
import { formatCurrency } from "@/lib/utils/number-format"
import type { Product } from "@/types"

function factsOf(listing: CatalogListing): PreviewFact[] {
  const facts: PreviewFact[] = [{ label: "Durum", value: listing.onSale ? "Satışta" : "Kapalı" }]
  if (listing.price > 0) facts.unshift({ label: "Fiyat", value: formatCurrency(listing.price) })
  if (listing.barcodes[0]) facts.push({ label: "Barkod", value: listing.barcodes[0] })
  return facts
}

/** İlanın resmi, adı, durumu ve fiyatı */
export function ListingInfo({ listing, note }: { listing: CatalogListing; note?: string }) {
  return (
    <>
      {listing.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={listing.imageUrl} alt="" loading="lazy" className="h-10 w-10 flex-shrink-0 rounded-lg border border-zinc-200 bg-white object-contain" />
      ) : (
        <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50"><Package className="h-4 w-4 text-zinc-300" /></span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-medium leading-snug text-zinc-900">{listing.title}</span>
        <span className="mt-0.5 block text-[12px] text-zinc-500">
          {listing.onSale ? "Satışta" : "Satışa kapalı"}
          {note && <span className="text-amber-700"> · {note}</span>}
        </span>
      </span>
      {listing.price > 0 && <span className="flex-shrink-0 text-[13px] font-medium tabular-nums text-zinc-700">{formatCurrency(listing.price)}</span>}
    </>
  )
}

export function ListingPreview({ listing, children }: { listing: CatalogListing; children: React.ComponentProps<typeof ImagePreview>["children"] }) {
  return <ImagePreview image={{ name: listing.title, imageUrl: listing.imageUrl }} facts={factsOf(listing)}>{children}</ImagePreview>
}

interface ListingPickerProps {
  productId: string
  platform: OnlinePlatform
  /** Henüz eşleşmemiş üründe hazır işaretli gelecek ilan */
  initialKeys?: string[]
  onLinked: (state: ListingState) => void
  onCancel: () => void
}

/** Panel ürününün platformdaki karşılıklarını seçtirir. Renk ve tatları ayrı ilan olan ürünlerde birden fazla seçilebilir. */
export function ListingPicker(props: ListingPickerProps) {
  return (
    <EnsureProducts>
      <div className="mb-3 rounded-xl border border-zinc-200 bg-zinc-50/60 p-3">
        <div className="mb-2 flex items-center justify-between gap-3">
          <p className="text-[12px] font-medium text-zinc-700">
            {PLATFORMS[props.platform].shortLabel}&apos;{props.platform === "trendyol" ? "da" : "nde"} hangi ürün? <span className="font-normal text-zinc-500">Birden fazla seçebilirsiniz.</span>
          </p>
          <button type="button" onClick={props.onCancel} className="text-[12px] font-medium text-zinc-500 hover:text-zinc-900">Vazgeç</button>
        </div>
        <PickerContent {...props} />
      </div>
    </EnsureProducts>
  )
}

function PickerContent(props: ListingPickerProps) {
  const { products, matcher, error, reload } = useListingCatalog(props.platform)
  const product = products.find(({ id }) => id === props.productId)

  if (error && !matcher) {
    return (
      <p role="alert" className="text-[12px] text-red-600">
        {error} <button type="button" onClick={reload} className="font-medium text-blue-600">Tekrar dene</button>
      </p>
    )
  }
  if (!matcher) return <Loader2 className="mx-auto my-6 h-4 w-4 animate-spin text-zinc-400" />
  if (!product) return <p role="alert" className="text-[12px] text-red-600">Ürün bulunamadı</p>
  return <Choices {...props} product={product} matcher={matcher} />
}

function Choices({ product, matcher, platform, initialKeys, onLinked }: ListingPickerProps & { product: Product; matcher: Matcher<Product> }) {
  const current = useMemo(() => matcher.listingsOf(product.id) ?? [], [matcher, product.id])
  const [selected, setSelected] = useState<CatalogListing[]>(() =>
    current.length > 0 ? current : matcher.candidates(product, "").filter((listing) => initialKeys?.includes(listing.key)))
  /** İşareti kaldırılan satır, vazgeçilebilsin diye listede kalır */
  const [seen, setSeen] = useState(selected)
  const [search, setSearch] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const query = useDeferredValue(search.trim())

  const isSelected = (listing: CatalogListing) => selected.some(({ key }) => key === listing.key)
  const seenKeys = new Set(seen.map(({ key }) => key))
  const found = useMemo(() => matcher.candidates(product, query), [matcher, product, query])
  const variants = useMemo(() => matcher.variants(product.id, selected), [matcher, product.id, selected])
    .filter((listing) => !seenKeys.has(listing.key))
  const others = found.filter((listing) => !seenKeys.has(listing.key) && !variants.some(({ key }) => key === listing.key))
  const changed = selected.length !== current.length || selected.some((listing) => !current.some(({ key }) => key === listing.key))

  const toggle = (listing: CatalogListing) => {
    setSelected(isSelected(listing) ? selected.filter(({ key }) => key !== listing.key) : [...selected, listing])
    if (!seenKeys.has(listing.key)) setSeen([...seen, listing])
  }

  const save = async (keys: string[]) => {
    setSaving(true)
    setError(null)
    try {
      onLinked(await linkListings(platform, product, keys, keys.length > 0 ? variants.slice(0, 50).map(({ key }) => key) : []))
    } catch (linkError) {
      setError(linkError instanceof Error ? linkError.message : "Eşleştirilemedi")
      setSaving(false)
    }
  }

  const rows = (listings: CatalogListing[], title?: string, action?: ReactNode) => listings.length > 0 && (
    <section>
      {title && (
        <div className="flex items-center justify-between gap-3 bg-zinc-50 px-3 py-1.5 text-[12px] text-zinc-500">
          <span>{title}</span>
          {action}
        </div>
      )}
      <div className="divide-y divide-zinc-100">
        {listings.map((listing) => {
          const owner = matcher.ownerOf(listing.key)
          return (
            <ListingPreview key={listing.key} listing={listing}>
              <label className="flex w-full cursor-pointer items-center gap-3 px-3 py-2.5 transition-colors hover:bg-zinc-50">
                <Checkbox
                  checked={isSelected(listing)}
                  disabled={saving}
                  onCheckedChange={() => toggle(listing)}
                  className="border-zinc-300 bg-white data-[state=checked]:border-blue-600 data-[state=checked]:bg-blue-600 data-[state=checked]:text-white"
                />
                <ListingInfo listing={listing} note={owner && owner.id !== product.id ? `Şu an bağlı: ${owner.name}` : undefined} />
              </label>
            </ListingPreview>
          )
        })}
      </div>
    </section>
  )

  return (
    <>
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

      <div className="mt-2 max-h-[320px] divide-y divide-zinc-200 overflow-y-auto rounded-lg border border-zinc-200 bg-white empty:hidden">
        {rows(seen)}
        {rows(variants, "Bunlar da aynı ürünün çeşidi olabilir", (
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              setSelected([...selected, ...variants])
              setSeen([...seen, ...variants])
            }}
            className="font-medium text-blue-600 hover:text-blue-700"
          >
            Hepsini seç
          </button>
        ))}
        {rows(others, seen.length + variants.length > 0 ? (query ? "Arama sonuçları" : "Benzer ürünler") : undefined)}
      </div>
      {found.length === 0 && (
        <p className="mt-3 text-[13px] text-zinc-500">{query ? "Sonuç yok. Daha az veya farklı bir kelime deneyin." : "Benzer ürün bulunamadı, yukarıdan arayın."}</p>
      )}

      {error && <p role="alert" className="mt-2 text-[12px] text-red-600">{error}</p>}
      <div className="mt-3 flex items-center justify-between gap-3">
        <button type="button" disabled={saving} onClick={() => save([])} className="text-[12px] font-medium text-blue-600 hover:text-blue-700 disabled:opacity-60">
          Bu platformda satılmıyor
        </button>
        <button
          type="button"
          disabled={saving || selected.length === 0 || !changed}
          onClick={() => save(selected.map(({ key }) => key))}
          className="flex h-9 items-center gap-2 rounded-lg bg-zinc-900 px-4 text-[13px] font-medium text-white shadow-sm transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {selected.length > 1 ? `${selected.length} ürünü eşleştir` : "Eşleştir"}
        </button>
      </div>
    </>
  )
}
