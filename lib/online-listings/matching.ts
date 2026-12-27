import { createProductSuggester, type ProductSuggestion } from "../search/suggest.ts"
import type { Catalog, CatalogListing, Listing, ListingLinks, ManualLink } from "./core.ts"
import { areVariants, parseVariant, type VariantName } from "./variants.ts"

export interface MatchableProduct {
  id: string
  name: string
  barcode?: string | null
}

/** Aynı ürünün barkodu platformlarda başına sıfır eklenmiş olabiliyor. */
export const codeKey = (value: string) => {
  const code = value.trim()
  return /^\d{8,}$/.test(code) ? code.replace(/^0+/, "") : code
}
export const codesOf = (listing: Pick<Listing, "key" | "barcodes">) =>
  Array.from(new Set([...listing.barcodes, listing.key].filter(Boolean).map(codeKey)))

/**
 * Her ürünün ilanlarını bulur: elle eşleştirilenler, sipariş onayında öğrenilenler ve aynı barkodlu olanlar.
 * Bir ürünün birden fazla ilanı olabilir, bir ilan ise tek ürüne aittir.
 * undefined: eşleşme yok, null: bu platformda satılmıyor.
 */
export function matchListings<T extends Listing>(products: MatchableProduct[], listings: T[], links: ListingLinks): Map<string, T[] | null | undefined> {
  const byKey = new Map(listings.map((listing) => [listing.key, listing]))
  const byCode = new Map<string, T[]>()
  listings.forEach((listing) => codesOf(listing).forEach((code) => byCode.set(code, [...(byCode.get(code) ?? []), listing])))

  const manual = new Map(links.manual.map((link) => [link.productId, link]))
  const manualOwner = new Map(links.manual.flatMap((link) => link.keys.map((key) => [key, link.productId] as const)))
  const orderOwners = new Map<string, Set<string>>()
  const fromOrders = new Map<string, T[]>()
  links.orders.forEach(({ code, productId }) => byCode.get(codeKey(code))?.forEach((listing) => {
    orderOwners.set(listing.key, (orderOwners.get(listing.key) ?? new Set()).add(productId))
    fromOrders.set(productId, [...(fromOrders.get(productId) ?? []), listing])
  }))
  // Elle eşleştirme, çelişen sipariş eşleşmesini siler. Yine de başka ürüne ait bir sipariş eşleşmesi varsa o daha yenidir.
  const freeFor = (listing: T, productId: string) => {
    const owners = orderOwners.get(listing.key)
    return !owners || owners.has(productId)
  }

  return new Map(products.map((product) => {
    const link = manual.get(product.id)
    const linked = (link?.keys ?? []).flatMap((key) => byKey.get(key) ?? []).filter((listing) => freeFor(listing, product.id))
    const ignoreBarcode = !!link && (link.keys.length === 0 || link.excluded === null)
    const sameBarcode = !product.barcode || ignoreBarcode
      ? []
      : (byCode.get(codeKey(product.barcode)) ?? []).filter((listing) =>
          freeFor(listing, product.id) && !link?.excluded?.includes(listing.key) && (manualOwner.get(listing.key) ?? product.id) === product.id)
    const found = Array.from(new Set([...linked, ...(fromOrders.get(product.id) ?? []), ...sameBarcode]))
    return [product.id, found.length > 0 ? found : link && link.keys.length === 0 ? null : undefined]
  }))
}

/**
 * Verilen ilanların yalnızca rengi veya tadı farklı olan diğerlerini bulur.
 * Kullanıcıya öneri olarak gösterilir, kendiliğinden bağlanmaz.
 */
export function createVariantFinder<T extends Listing>(listings: T[]) {
  const names = new Map<string, VariantName>()
  const nameOf = (listing: T) => {
    const known = names.get(listing.key) ?? parseVariant(listing)
    names.set(listing.key, known)
    return known
  }
  return (linked: T[], skip: (listing: T) => boolean): T[] => {
    const keys = new Set(linked.map((listing) => listing.key))
    return listings.filter((listing) => !keys.has(listing.key) && !skip(listing) && linked.some((own) => areVariants(nameOf(own), nameOf(listing))))
  }
}

/**
 * Ürünün ilanlarını kullanıcının seçtikleriyle değiştirir ve bağların yeni halini döner.
 * keys boşsa ürün bu platformda satılmıyor, null ise elle eşleştirme kaldırılır.
 * rejected: önerilip seçilmeyen ilanlar; bir daha önerilmez.
 */
export function relink(product: MatchableProduct, keys: string[] | null, listings: Listing[], links: ListingLinks, rejected: string[] = []): ListingLinks {
  const others = links.manual.filter((link) => link.productId !== product.id)
  if (keys === null) return { ...links, manual: others }

  const chosen = new Set(keys)
  const keysByCode = new Map<string, string[]>()
  listings.forEach((listing) => codesOf(listing).forEach((code) => keysByCode.set(code, [...(keysByCode.get(code) ?? []), listing.key])))

  // Barkodu tuttuğu halde seçilmeyen ilan bir daha kendiliğinden bağlanmasın.
  const previous = links.manual.find((link) => link.productId === product.id)
  const automatic = product.barcode ? keysByCode.get(codeKey(product.barcode)) ?? [] : []
  const excluded = Array.from(new Set([...(previous?.excluded ?? []), ...automatic, ...rejected])).filter((key) => !chosen.has(key))

  const manual = others.flatMap((link): ManualLink[] => {
    if (!link.keys.some((key) => chosen.has(key))) return [link]
    const rest = link.keys.filter((key) => !chosen.has(key))
    return rest.length > 0 ? [{ ...link, keys: rest }] : []
  })
  const orders = links.orders.filter(({ code, productId }) => {
    const linked = keysByCode.get(codeKey(code)) ?? []
    if (linked.length === 0) return true
    return productId === product.id ? linked.some((key) => chosen.has(key)) : !linked.some((key) => chosen.has(key))
  })
  return { manual: [...manual, { productId: product.id, keys, excluded }], orders }
}

const TOP_COUNT = 3
const SEARCH_LIMIT = 30
/** Çeşit, panelde başka bir ürüne belirgin biçimde daha çok benziyorsa önerilmez */
const RIVAL_MARGIN = 0.02

type ListingSuggester = (name: string, barcode?: string | null) => ProductSuggestion<{ listing: CatalogListing }>[]
/** İlan sıralayıcısını kurmak pahalıdır; eşleştirme yapıldıkça ilanlar değişmediği için aynısı kullanılır. */
const listingSuggesters = new WeakMap<CatalogListing[], ListingSuggester>()

function suggesterFor(listings: CatalogListing[]): ListingSuggester {
  const existing = listingSuggesters.get(listings)
  if (existing) return existing
  const suggester = createProductSuggester(listings.map((listing) => ({
    id: listing.key, name: listing.title, barcode: listing.barcodes[0] ?? listing.key, listing,
  })))
  listingSuggesters.set(listings, suggester)
  return suggester
}

/** Bir platformun ilanlarını panel ürünleriyle karşılaştırır; eşleştirme ekranlarının tek kaynağıdır. */
export function createMatcher<P extends MatchableProduct>(products: P[], { listings, links }: Catalog) {
  const matches = matchListings(products, listings, links)
  const productById = new Map(products.map((product) => [product.id, product]))
  const owners = new Map<string, P>()
  matches.forEach((found, productId) => found?.forEach((listing) => owners.set(listing.key, productById.get(productId)!)))

  const rejected = new Map(links.manual.map((link) => [link.productId, link.excluded]))
  const findVariants = createVariantFinder(listings)
  const similarListings: ListingSuggester = (name, barcode) => suggesterFor(listings)(name, barcode)
  let suggestProduct: ((name: string) => ProductSuggestion<{ id: string }>[]) | null = null
  const similarProducts = new Map<string, ProductSuggestion<{ id: string }>[]>()
  const fits = (listing: CatalogListing, productId: string) => {
    suggestProduct ??= createProductSuggester(products.map(({ id, name }) => ({ id, name, barcode: null })))
    const ranked = similarProducts.get(listing.key) ?? suggestProduct(listing.title)
    similarProducts.set(listing.key, ranked)
    const own = ranked.find((suggestion) => suggestion.product.id === productId)
    return !!own && own.score >= ranked[0].score - RIVAL_MARGIN
  }

  return {
    /** undefined: eşleşme yok, null: bu platformda satılmıyor */
    listingsOf: (productId: string) => matches.get(productId),
    ownerOf: (key: string) => owners.get(key),
    /** Ürüne en çok benzeyen, henüz kimseye ait olmayan ilan */
    guess(product: P): { listing: CatalogListing; score: number } | null {
      const best = similarListings(product.name, product.barcode).find(({ product: { listing } }) => !owners.has(listing.key))
      return best ? { listing: best.product.listing, score: best.score } : null
    },
    candidates: (product: P, query: string): CatalogListing[] =>
      (query ? similarListings(query).slice(0, SEARCH_LIMIT) : similarListings(product.name, product.barcode).slice(0, TOP_COUNT))
        .map((suggestion) => suggestion.product.listing),
    /** Seçili ilanların, bu ürüne ait olabilecek diğer renk ve tatları */
    variants: (productId: string, selected: CatalogListing[]): CatalogListing[] =>
      selected.length === 0 ? [] : findVariants(selected, (listing) => owners.has(listing.key) || !(listing.price > 0))
        .filter((listing) => !rejected.get(productId)?.includes(listing.key) && fits(listing, productId)),
  }
}

export type Matcher<P extends MatchableProduct> = ReturnType<typeof createMatcher<P>>
