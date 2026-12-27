"use client"

import { useEffect, useMemo, useState, type ReactNode } from "react"
import { Loader2, Package, RefreshCw, Search } from "lucide-react"
import { ProductPreview } from "@/components/image-preview"
import { ListingInfo, ListingPicker, ListingPreview } from "@/components/online-listings/listing-picker"
import { LINK_BUTTON, ListingSwitch, canOpenRest, describeListing } from "@/components/online-listings/listing-switches"
import { PLATFORM_STYLES } from "@/components/online-orders/platform-style"
import { ProductImage } from "@/components/product-image"
import { ToastAction } from "@/components/ui/toast"
import { useAuth } from "@/contexts/auth-context"
import { linkListings, useListingCatalog } from "@/hooks/use-listing-catalog"
import { LISTING_PLATFORMS, changeListings } from "@/hooks/use-online-listings"
import { useToast } from "@/hooks/use-toast"
import { stateOfListings, type CatalogListing, type ListingState } from "@/lib/online-listings/core"
import type { Matcher } from "@/lib/online-listings/matching"
import { PLATFORMS, type OnlinePlatform } from "@/lib/online-orders/platforms"
import { normalizeSearchText } from "@/lib/search/core"
import { formatCurrency, formatNumber } from "@/lib/utils/number-format"
import type { Product } from "@/types"

type Tab = "closed" | "open" | "unmatched"

const PAGE_SIZE = 40
/** Bundan az benzeyen ilan tek tıkla eşleştirilecek kadar güvenilir değildir */
const MIN_GUESS_SCORE = 0.6
const GUESS_SLICE_MS = 12

const DESCRIPTIONS: Record<Tab, string> = {
  closed: "Panelde stoğu olduğu halde online satışa kapalı ürünler.",
  open: "Panelde stoğu bitmiş ama online satışta görünen ürünler.",
  unmatched: "Online karşılığı bulunamayan ürünler. Burada satmadıklarınızı “Satılmıyor” ile listeden çıkarın.",
}
const EMPTY_TEXTS: Record<Tab, string> = {
  closed: "Stokta olup kapalı kalan ürün yok.",
  open: "Stoğu bitip açık kalan ürün yok.",
  unmatched: "Eşleşmemiş ürün yok.",
}
const OUTLINE_BUTTON =
  "h-8 flex-shrink-0 rounded-lg border border-zinc-200 bg-white px-3 text-[12px] font-medium text-zinc-700 shadow-sm transition-colors hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40"
const PRIMARY_BUTTON =
  "h-8 flex-shrink-0 rounded-lg bg-zinc-900 px-3 text-[12px] font-medium text-white shadow-sm transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"

interface Guess {
  listing: CatalogListing
  score: number
}

export default function OnlineListingsPage() {
  const { userProfile, loading } = useAuth()
  const [platform, setPlatform] = useState<OnlinePlatform>(LISTING_PLATFORMS[0])

  if (loading) return <Loader2 className="mx-auto mt-24 h-5 w-5 animate-spin text-zinc-400" />
  if (userProfile?.role !== "admin") {
    return <p className="p-10 text-center text-[13px] text-zinc-500">Bu sayfaya erişim yetkiniz yok</p>
  }

  return (
    <div className="min-h-screen bg-[#F9FAFB] font-sans text-zinc-900">
      <div className="mx-auto max-w-[900px] px-4 py-6 sm:px-6 sm:py-8">
        <h1 className="text-[28px] font-semibold leading-tight tracking-tight sm:text-[32px]">Online satış kontrolü</h1>
        <div role="group" aria-label="Platform" className="mt-5 inline-flex rounded-lg border border-zinc-200 bg-zinc-100 p-0.5">
          {LISTING_PLATFORMS.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={platform === item}
              onClick={() => setPlatform(item)}
              className={`flex h-9 items-center gap-2 rounded-md px-3.5 text-[13px] font-medium transition-colors ${platform === item ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-800"}`}
            >
              <span className={`h-2 w-2 rounded-full ${PLATFORM_STYLES[item].dot}`} />
              {PLATFORMS[item].label}
            </button>
          ))}
        </div>
        <PlatformControl key={platform} platform={platform} />
      </div>
    </div>
  )
}

function PlatformControl({ platform }: { platform: OnlinePlatform }) {
  const { products, matcher, configured, loading, error, reload } = useListingCatalog(platform)
  const [tab, setTab] = useState<Tab>("closed")
  const [search, setSearch] = useState("")
  /** Bu ekranda değiştirilenler; satır kaybolmasın, yeni durumu görünsün diye yenilenene kadar tutulur */
  const [states, setStates] = useState<Record<string, ListingState>>({})

  const groups = useMemo(() => {
    const result: Record<Tab, Product[]> = { closed: [], open: [], unmatched: [] }
    if (!matcher) return result
    const rank = new Map<string, number>()
    products.forEach((product) => {
      const listings = matcher.listingsOf(product.id)
      if (listings === null) return
      if (!listings) return void result.unmatched.push(product)
      const state = stateOfListings(listings)
      if (product.stock <= 0) {
        if (state.onSale) result.open.push(product)
      } else if (!state.onSale || state.openable > 0) {
        // Önce tamamen kapalı olanlar, sonra bir çeşidi kapalı olanlar, en son açılamayanlar
        rank.set(product.id, state.blocked ? 2 : state.onSale ? 1 : 0)
        result.closed.push(product)
      }
    })
    result.closed.sort((a, b) => rank.get(a.id)! - rank.get(b.id)!)
    return result
  }, [matcher, products])

  if (!configured) return <p className="mt-8 text-[13px] text-zinc-500">{PLATFORMS[platform].label} bağlı değil.</p>
  if (!matcher) {
    return error ? (
      <p role="alert" className="mt-8 text-[13px] text-red-600">
        {error} <button type="button" onClick={reload} className={LINK_BUTTON}>Tekrar dene</button>
      </p>
    ) : (
      <p className="mt-10 flex items-center gap-2 text-[13px] text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" /> Ürünler karşılaştırılıyor</p>
    )
  }

  const tabs: Array<{ key: Tab; label: string }> = [
    { key: "closed", label: "Stokta var, kapalı" },
    { key: "open", label: "Stok yok, satışta" },
    { key: "unmatched", label: "Eşleşmemiş" },
  ]
  // Bu ekranda düzeltilen ürün listede dursa da artık sayılmaz.
  const countOf = (key: Tab) => groups[key].filter(({ id }) => {
    const state = states[id]
    return state?.status !== "matched" || (key === "closed" ? !state.onSale || state.openable > 0 : state.onSale)
  }).length
  const words = normalizeSearchText(search).split(" ").filter(Boolean)
  const shown = groups[tab].filter((product) => {
    const text = `${normalizeSearchText(product.name)} ${product.barcode ?? ""}`
    return words.every((word) => text.includes(word))
  })

  return (
    <div className="mt-4">
      <div role="tablist" className="flex overflow-x-auto border-b border-zinc-200">
        {tabs.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`relative flex items-center gap-2 whitespace-nowrap px-3 py-3 text-[13px] font-medium transition-colors sm:px-4 ${tab === key ? "text-zinc-900" : "text-zinc-500 hover:text-zinc-700"}`}
          >
            {label}
            <span className={`text-[12px] font-semibold tabular-nums ${tab === key ? "text-zinc-900" : "text-zinc-400"}`}>{countOf(key)}</span>
            {tab === key && <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-blue-600" />}
          </button>
        ))}
      </div>

      <p className="mt-4 text-[13px] text-zinc-500">{DESCRIPTIONS[tab]}</p>
      <div className="mt-3 flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Listede ara"
            aria-label="Listede ara"
            className="h-10 w-full rounded-lg border border-zinc-200 bg-white pl-9 pr-3 text-[16px] placeholder:text-zinc-400 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 sm:h-9 sm:text-[13px]"
          />
        </div>
        <button
          type="button"
          onClick={() => {
            setStates({})
            reload()
          }}
          disabled={loading}
          className="flex h-10 items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 text-[13px] font-medium text-zinc-700 shadow-sm transition-colors hover:bg-zinc-50 disabled:opacity-60 sm:h-9"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Yenile
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-[12px] text-red-600">{error}</p>}

      {tab === "unmatched" && !words.length && <VariantSuggestions platform={platform} products={products} matcher={matcher} />}
      {groups[tab].length === 0 ? (
        <p className="mt-10 text-center text-[13px] text-zinc-500">{EMPTY_TEXTS[tab]}</p>
      ) : tab === "unmatched" ? (
        <UnmatchedList key={platform} platform={platform} products={shown} matcher={matcher} />
      ) : (
        <SwitchList
          key={tab}
          platform={platform}
          products={shown}
          matcher={matcher}
          opening={tab === "closed"}
          states={states}
          onState={(id, state) => setStates((current) => ({ ...current, [id]: state }))}
        />
      )}
    </div>
  )
}

/** Uzun listeyi parça parça gösterir */
function ProductList({ products, children }: { products: Product[]; children: (product: Product) => ReactNode }) {
  const [limit, setLimit] = useState(PAGE_SIZE)
  if (products.length === 0) return <p className="mt-10 text-center text-[13px] text-zinc-500">Aramaya uyan ürün yok.</p>
  return (
    <>
      <ul className="mt-3 divide-y divide-zinc-100 rounded-xl border border-zinc-200 bg-white">
        {products.slice(0, limit).map((product) => <li key={product.id} className="px-3 py-3 sm:px-4">{children(product)}</li>)}
      </ul>
      {products.length > limit && (
        <button type="button" onClick={() => setLimit(limit + PAGE_SIZE)} className={`${OUTLINE_BUTTON} mx-auto mt-4 block`}>
          Daha fazla göster ({products.length - limit})
        </button>
      )}
    </>
  )
}

function ProductRow({ product, detail, children }: { product: Product; detail?: ReactNode; children?: ReactNode }) {
  const amount = `${formatNumber(product.stock, product.unit === "kg" ? 2 : 0)} ${product.unit}`
  return (
    <div className="flex items-center gap-3">
      <ProductPreview product={product}>
        <span className="flex-shrink-0">
          <ProductImage
            product={product}
            overlaySize="sm"
            className="h-11 w-11 rounded-lg border border-zinc-200 bg-zinc-50"
            imgClassName="object-contain"
            fallback={<span className="flex h-full items-center justify-center"><Package className="h-4 w-4 text-zinc-300" /></span>}
          />
        </span>
      </ProductPreview>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium leading-snug">{product.name}</p>
        <p className="mt-0.5 text-[12px] text-zinc-500">
          <span className={product.stock <= 0 ? "text-red-600" : ""}>Stok {amount}</span> · {formatCurrency(product.salePrice)}
        </p>
        {detail}
      </div>
      {children}
    </div>
  )
}

function SwitchList({ platform, products, matcher, opening, states, onState }: {
  platform: OnlinePlatform
  products: Product[]
  matcher: Matcher<Product>
  /** Kapalı ürünler sekmesi: toplu işlem açmak içindir */
  opening: boolean
  states: Record<string, ListingState>
  onState: (productId: string, state: ListingState) => void
}) {
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set())
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [picking, setPicking] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)

  const stateOf = (product: Product): ListingState => {
    const listings = matcher.listingsOf(product.id)
    return states[product.id] ?? (listings ? stateOfListings(listings) : { status: listings === null ? "notSold" : "unmatched" })
  }
  const change = async (ids: string[], onSale: boolean) => {
    setBusy((current) => new Set([...current, ...ids]))
    setErrors((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !ids.includes(id))))
    for (const { productId, error, state } of await changeListings(platform, ids, onSale)) {
      if (error) setErrors((current) => ({ ...current, [productId]: error }))
      if (state) onState(productId, state)
    }
    setBusy((current) => new Set([...current].filter((id) => !ids.includes(id))))
  }
  const targets = products.filter((product) => {
    const state = stateOf(product)
    return state.status === "matched" && (opening ? !state.onSale && !state.blocked : state.onSale)
  }).map(({ id }) => id)

  return (
    <>
      <div className="mt-3 flex min-h-8 flex-wrap items-center gap-2 text-[13px]">
        {confirming ? (
          <>
            <span className="mr-1 text-zinc-700">{targets.length} ürün {PLATFORMS[platform].label} üzerinde satışa {opening ? "açılsın" : "kapatılsın"} mı?</span>
            <button type="button" onClick={() => setConfirming(false)} className={OUTLINE_BUTTON}>Vazgeç</button>
            <button
              type="button"
              className={PRIMARY_BUTTON}
              onClick={() => {
                setConfirming(false)
                change(targets, opening)
              }}
            >
              {opening ? "Evet, aç" : "Evet, kapat"}
            </button>
          </>
        ) : (
          <button type="button" disabled={targets.length === 0 || busy.size > 0} onClick={() => setConfirming(true)} className={OUTLINE_BUTTON}>
            {opening ? "Hepsini aç" : "Hepsini kapat"} ({targets.length})
          </button>
        )}
      </div>
      <ProductList products={products}>
        {(product) => {
          const state = stateOf(product)
          const isBusy = busy.has(product.id)
          return (
            <>
              <ProductRow
                product={product}
                detail={
                  <p className="mt-0.5 text-[12px] text-zinc-500">
                    {describeListing(state, isBusy)}
                    {" · "}
                    <button type="button" disabled={isBusy} onClick={() => setPicking(picking === product.id ? null : product.id)} className="font-medium text-zinc-500 underline-offset-2 hover:text-zinc-900 hover:underline">
                      Eşleşmeyi değiştir
                    </button>
                  </p>
                }
              >
                {isBusy ? (
                  <Loader2 className="h-4 w-4 flex-shrink-0 animate-spin text-zinc-400" />
                ) : state.status === "matched" && (
                  <>
                    {canOpenRest(state) && product.stock > 0 && (
                      <button type="button" onClick={() => change([product.id], true)} className={`${LINK_BUTTON} flex-shrink-0`}>Kalanı aç</button>
                    )}
                    <ListingSwitch checked={state.onSale} disabled={!!state.blocked} label={`${product.name} satışı`} onChange={(onSale) => change([product.id], onSale)} />
                  </>
                )}
              </ProductRow>
              {errors[product.id] && <p role="alert" className="mt-1.5 text-[12px] text-red-600">{errors[product.id]}</p>}
              {picking === product.id && (
                <div className="mt-3">
                  <ListingPicker
                    productId={product.id}
                    platform={platform}
                    onCancel={() => setPicking(null)}
                    onLinked={(linked) => {
                      onState(product.id, linked)
                      setPicking(null)
                    }}
                  />
                </div>
              )}
            </>
          )
        }}
      </ProductList>
    </>
  )
}

/** Her ürün için en yakın ilanı, sayfayı dondurmadan sırayla bulur. */
function useGuesses(products: Product[], matcher: Matcher<Product>): Map<string, Guess | null> | null {
  const [guesses, setGuesses] = useState<Map<string, Guess | null> | null>(null)
  useEffect(() => {
    const found = new Map<string, Guess | null>()
    let index = 0
    let timer = 0
    const work = () => {
      const start = performance.now()
      while (index < products.length && performance.now() - start < GUESS_SLICE_MS) {
        const guess = matcher.guess(products[index])
        found.set(products[index].id, guess && guess.score >= MIN_GUESS_SCORE ? guess : null)
        index += 1
      }
      if (index < products.length) timer = window.setTimeout(work)
      else setGuesses(found)
    }
    timer = window.setTimeout(work)
    return () => window.clearTimeout(timer)
  }, [products, matcher])
  return guesses
}

/** Eşleşmiş ürünlerin, henüz bağlanmamış başka renk veya tatları */
function VariantSuggestions({ platform, products, matcher }: { platform: OnlinePlatform; products: Product[]; matcher: Matcher<Product> }) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const suggestions = useMemo(() => products.flatMap((product) => {
    const linked = matcher.listingsOf(product.id)
    const variants = linked ? matcher.variants(product.id, linked) : []
    return linked && variants.length > 0 ? [{ product, linked, variants }] : []
  }), [products, matcher])
  if (suggestions.length === 0) return null

  const answer = async (product: Product, linked: CatalogListing[], listing: CatalogListing, accepted: boolean) => {
    setBusy(true)
    const keys = linked.map(({ key }) => key)
    try {
      await linkListings(platform, product, accepted ? [...keys, listing.key] : keys, accepted ? [] : [listing.key])
    } catch (error) {
      toast({ title: "Kaydedilemedi", description: error instanceof Error ? error.message : undefined, variant: "destructive" })
    }
    setBusy(false)
  }

  return (
    <section className="mt-5">
      <h2 className="text-[14px] font-semibold">Bunlar da aynı ürün mü?</h2>
      <p className="mt-0.5 text-[13px] text-zinc-500">Eşleşmiş ürünlerin başka renk veya tadı olabilecek online ürünler.</p>
      <ProductList products={suggestions.map(({ product }) => product)}>
        {(product) => {
          const { linked, variants } = suggestions.find((suggestion) => suggestion.product.id === product.id)!
          return (
            <>
              <ProductRow product={product} detail={<p className="mt-0.5 text-[12px] text-zinc-500">Bağlı: {linked.map(({ title }) => title).join(", ")}</p>} />
              {variants.map((listing) => (
                <ListingPreview key={listing.key} listing={listing}>
                  <div className="mt-2.5 flex flex-wrap items-center justify-end gap-2 rounded-lg border border-zinc-200 bg-zinc-50/60 p-2 pr-2.5 sm:ml-14">
                    <div className="flex min-w-[200px] flex-1 items-center gap-3"><ListingInfo listing={listing} /></div>
                    <button type="button" disabled={busy} onClick={() => answer(product, linked, listing, false)} className={OUTLINE_BUTTON}>Değil</button>
                    <button type="button" disabled={busy} onClick={() => answer(product, linked, listing, true)} className={PRIMARY_BUTTON}>Evet, ekle</button>
                  </div>
                </ListingPreview>
              ))}
            </>
          )
        }}
      </ProductList>
      <h2 className="mt-8 text-[14px] font-semibold">Eşleşmemiş ürünler</h2>
    </section>
  )
}

function UnmatchedList({ platform, products, matcher }: { platform: OnlinePlatform; products: Product[]; matcher: Matcher<Product> }) {
  const { toast } = useToast()
  const [inStockOnly, setInStockOnly] = useState(true)
  const [picking, setPicking] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const idsKey = products.filter((product) => !inStockOnly || product.stock > 0).map(({ id }) => id).join("|")
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const visible = useMemo(() => products.filter((product) => !inStockOnly || product.stock > 0), [idsKey])
  const guesses = useGuesses(visible, matcher)
  const sorted = useMemo(
    () => guesses && [...visible].sort((a, b) => (guesses.get(b.id)?.score ?? 0) - (guesses.get(a.id)?.score ?? 0)),
    [visible, guesses]
  )

  const link = async (product: Product, keys: string[] | null) => {
    setBusy(product.id)
    try {
      await linkListings(platform, product, keys)
      if (keys) announce(product, keys.length > 0)
    } catch (error) {
      toast({ title: "Kaydedilemedi", description: error instanceof Error ? error.message : undefined, variant: "destructive" })
    }
    setBusy(null)
  }
  const announce = (product: Product, matched: boolean) => {
    toast({
      title: matched ? "Eşleştirildi" : "Satılmıyor olarak işaretlendi",
      description: product.name,
      action: <ToastAction altText="Geri al" onClick={() => link(product, null)}>Geri al</ToastAction>,
    })
  }

  return (
    <>
      <label className="mt-3 inline-flex min-h-8 cursor-pointer items-center gap-2 text-[13px] text-zinc-700">
        <input type="checkbox" checked={inStockOnly} onChange={(event) => setInStockOnly(event.target.checked)} className="h-4 w-4 accent-blue-600" />
        Yalnızca stokta olanlar
      </label>
      {!sorted ? (
        <p className="mt-8 flex items-center justify-center gap-2 text-[13px] text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" /> Öneriler hazırlanıyor</p>
      ) : (
        <ProductList products={sorted}>
          {(product) => {
            const best = guesses?.get(product.id)
            const guess = best && !matcher.ownerOf(best.listing.key) ? best : null
            const variants = guess ? matcher.variants(product.id, [guess.listing]).length : 0
            const isBusy = busy === product.id
            return (
              <>
                <ProductRow product={product}>
                  <div className="flex flex-shrink-0 items-center gap-3">
                    <button type="button" disabled={!!busy} onClick={() => setPicking(picking === product.id ? null : product.id)} className={LINK_BUTTON}>{guess ? "Başka seç" : "Eşleştir"}</button>
                    <button type="button" disabled={!!busy} onClick={() => link(product, [])} className="text-[12px] font-medium text-zinc-500 transition-colors hover:text-zinc-900">Satılmıyor</button>
                  </div>
                </ProductRow>
                {picking === product.id ? (
                  <div className="mt-3">
                    <ListingPicker
                      productId={product.id}
                      platform={platform}
                      initialKeys={guess ? [guess.listing.key] : undefined}
                      onCancel={() => setPicking(null)}
                      onLinked={(state) => {
                        setPicking(null)
                        announce(product, state.status === "matched")
                      }}
                    />
                  </div>
                ) : guess && (
                  <ListingPreview listing={guess.listing}>
                    <div className="mt-2.5 flex items-center gap-3 rounded-lg border border-zinc-200 bg-zinc-50/60 p-2 pr-2.5 sm:ml-14">
                      <ListingInfo listing={guess.listing} />
                      {variants > 0 ? (
                        <button type="button" disabled={!!busy} onClick={() => setPicking(product.id)} className={PRIMARY_BUTTON}>{variants + 1} çeşidi gör</button>
                      ) : (
                        <button type="button" disabled={!!busy} onClick={() => link(product, [guess.listing.key])} className={PRIMARY_BUTTON}>
                          {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Eşleştir"}
                        </button>
                      )}
                    </div>
                  </ListingPreview>
                )}
              </>
            )
          }}
        </ProductList>
      )}
    </>
  )
}
