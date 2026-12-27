import { FieldValue, type Firestore } from "firebase-admin/firestore"
import type {
  Listing, ListingCandidate, ListingChange, ListingChangeResult, ListingState,
} from "../online-listings/core.ts"
import type { OnlinePlatform } from "../online-orders/platforms.ts"
import { createProductSuggester } from "../search/suggest.ts"
import { OrderActionError, PRODUCT_LINKS, idOf, isActive } from "./online-orders.ts"
import { PlatformApiError } from "./platform-api-error.ts"

export const LISTING_LINKS = "online_listing_links"
export const LISTING_CHANGES = "online_listing_changes"

const CACHE_MS = 15_000
/** Yemeksepeti değişikliğin uygulanmasının 15 dakikayı bulabileceğini söylüyor. */
const SETTLE_MS = 20 * 60_000
const VERIFY_ATTEMPTS = 3
const TOP_COUNT = 3
const SEARCH_LIMIT = 30

export interface SetOnSaleResult {
  error: string | null
  /** İstek alındı ama sonucu henüz belli değil */
  pending: boolean
}

export interface ListingClient {
  list(): Promise<Listing[]>
  /** İlan satışa açılamıyorsa nedeni */
  openBlocker(listing: Listing): string | null
  setOnSale(listings: Listing[], onSale: boolean): Promise<Map<string, SetOnSaleResult>>
}

/** Kullanıcının elle yaptığı eşleştirme. keys boşsa ürün o platformda satılmıyor. */
interface ListingLink {
  productId: string
  platform: OnlinePlatform
  keys: string[]
}

type ProductInfo = { id: string; name: string; barcode: string }

const messageOf = (error: unknown) =>
  error instanceof PlatformApiError || error instanceof OrderActionError ? error.message : "Platforma ulaşılamadı."

/** Aynı ürünün barkodu platformlarda başına sıfır eklenmiş olabiliyor. */
const codeKey = (value: string) => {
  const code = value.trim()
  return /^\d{8,}$/.test(code) ? code.replace(/^0+/, "") : code
}
const codesOf = (listing: Listing) => Array.from(new Set([...listing.barcodes, listing.key].filter(Boolean)))

export class OnlineListings {
  private cache: { at: number; listings: Promise<Listing[]> } | null = null
  private db: Firestore
  readonly platform: OnlinePlatform
  private client: ListingClient
  private verifyPause: number

  constructor(db: Firestore, platform: OnlinePlatform, client: ListingClient, verifyPause = 2000) {
    this.db = db
    this.platform = platform
    this.client = client
    this.verifyPause = verifyPause
  }

  private list(fresh = false): Promise<Listing[]> {
    if (fresh || !this.cache || Date.now() - this.cache.at > CACHE_MS) {
      const listings = this.client.list()
      const entry = { at: Date.now(), listings }
      this.cache = entry
      listings.catch(() => {
        if (this.cache === entry) this.cache = null
      })
    }
    return this.cache!.listings
  }

  private linkRef(productId: string) {
    return this.db.collection(LISTING_LINKS).doc(idOf(this.platform, productId))
  }

  private changeRef(key: string) {
    return this.db.collection(LISTING_CHANGES).doc(idOf(this.platform, encodeURIComponent(key)))
  }

  private async products(ids: string[]): Promise<ProductInfo[]> {
    const docs = await Promise.all(ids.map((id) => this.db.collection("products").doc(id).get()))
    return docs.flatMap((doc) => {
      const data = doc.data()
      return data && isActive(data) ? [{ id: doc.id, name: String(data.name || ""), barcode: String(data.barcode || "") }] : []
    })
  }

  /**
   * Her ürünün ilanlarını bulur; sırasıyla elle eşleştirme, sipariş onayında yapılan eşleştirme, aynı barkod.
   * undefined: eşleşme yok, null: bu platformda satılmıyor.
   */
  private async match(products: ProductInfo[], listings: Listing[]): Promise<Map<string, Listing[] | null | undefined>> {
    const byKey = new Map(listings.map((listing) => [listing.key, listing]))
    const byCode = new Map<string, Listing[]>()
    listings.forEach((listing) => codesOf(listing).forEach((code) => {
      const key = codeKey(code)
      if (!byCode.get(key)?.includes(listing)) byCode.set(key, [...(byCode.get(key) ?? []), listing])
    }))
    const orderLinks = this.db.collection(PRODUCT_LINKS)
    const prefix = idOf(this.platform, "")

    const entries = await Promise.all(products.map(async (product) => {
      const link = (await this.linkRef(product.id).get()).data() as ListingLink | undefined
      if (link && link.keys.length === 0) return [product.id, null] as const
      const linked = link?.keys.flatMap((key) => byKey.get(key) ?? []) ?? []
      if (linked.length > 0) return [product.id, linked] as const

      const fromOrders = (await orderLinks.where("productId", "==", product.id).get()).docs
        .filter((doc) => doc.id.startsWith(prefix))
        .flatMap((doc) => byCode.get(codeKey(decodeURIComponent(doc.id.slice(prefix.length)))) ?? [])
      const sameBarcode: Listing[] = []
      for (const listing of product.barcode ? byCode.get(codeKey(product.barcode)) ?? [] : []) {
        // Kullanıcı bu ilanı sipariş onayında başka bir ürüne bağladıysa barkoda güvenilmez.
        const owners = await Promise.all(codesOf(listing).map((code) => orderLinks.doc(idOf(this.platform, encodeURIComponent(code))).get()))
        if (!owners.some((doc) => doc.exists && doc.data()!.productId !== product.id)) sameBarcode.push(listing)
      }
      const found = Array.from(new Set([...fromOrders, ...sameBarcode]))
      return [product.id, found.length > 0 ? found : undefined] as const
    }))
    return new Map(entries)
  }

  private async stateOf(listings: Listing[], now = Date.now()): Promise<ListingState> {
    const states = await Promise.all(listings.map(async (listing) => {
      const change = (await this.changeRef(listing.key).get()).data()
      // Platform isteği henüz uygulamadıysa eski durumu göstermek "olmadı" sanılmasına yol açar.
      const pending = !!change && change.onSale !== listing.onSale && now - Number(change.at) < SETTLE_MS
      return { onSale: pending ? change!.onSale as boolean : listing.onSale, pending, blocker: this.client.openBlocker(listing) }
    }))
    const onSale = states.some((state) => state.onSale)
    return {
      status: "matched",
      onSale,
      titles: listings.map((listing) => listing.title),
      pending: states.some((state) => state.pending),
      blocked: !onSale && states.every((state) => state.blocker) ? states[0].blocker : null,
    }
  }

  async status(productIds: string[]): Promise<Record<string, ListingState>> {
    try {
      const [products, listings] = await Promise.all([this.products(productIds), this.list()])
      const matches = await this.match(products, listings)
      return Object.fromEntries(await Promise.all(products.map(async ({ id }): Promise<[string, ListingState]> => {
        const match = matches.get(id)
        if (match === null) return [id, { status: "notSold" }]
        return [id, match ? await this.stateOf(match) : { status: "unmatched" }]
      })))
    } catch (error) {
      console.error(`${this.platform} listings failed:`, error)
      return Object.fromEntries(productIds.map((id) => [id, { status: "error", error: messageOf(error) }]))
    }
  }

  async change(changes: ListingChange[], userId: string): Promise<ListingChangeResult[]> {
    const results: ListingChangeResult[] = []
    try {
      const [products, listings] = await Promise.all([this.products(changes.map((change) => change.productId)), this.list(true)])
      const matches = await this.match(products, listings)

      for (const onSale of [false, true]) {
        const group = changes.filter((change) => change.onSale === onSale)
        const targets = new Map<string, Listing>()
        const wanted = group.map((change) => {
          const match = matches.get(change.productId) ?? []
          const usable = onSale ? match.filter((listing) => !this.client.openBlocker(listing)) : match
          // Platform henüz uygulamamış olabilir; açık görünmese de kapatma isteği yeniden gönderilir.
          usable.forEach((listing) => targets.set(listing.key, listing))
          return { change, match, usable }
        })

        let outcome = new Map<string, SetOnSaleResult>()
        let failure: string | null = null
        if (targets.size > 0) {
          try {
            outcome = await this.client.setOnSale(Array.from(targets.values()), onSale)
            await this.verify(outcome, onSale)
            await Promise.all(Array.from(outcome).filter(([, result]) => !result.error).map(([key]) =>
              this.changeRef(key).set({ platform: this.platform, key, onSale, at: Date.now(), userId, updatedAt: FieldValue.serverTimestamp() })
            ))
          } catch (error) {
            console.error(`${this.platform} listing change failed:`, error)
            failure = messageOf(error)
          }
        }
        for (const { change, match, usable } of wanted) {
          const outcomes = usable.map((listing) => outcome.get(listing.key))
          results.push({
            ...change,
            pending: outcomes.some((result) => result?.pending),
            error: match.length === 0
              ? "Önce ürünü eşleştirin"
              : usable.length === 0
                ? this.client.openBlocker(match[0])
                : failure ?? outcomes.find((result) => result?.error)?.error ?? null,
          })
        }
      }
    } catch (error) {
      console.error(`${this.platform} listing change failed:`, error)
      return changes.map((change) => ({ ...change, pending: false, error: messageOf(error) }))
    }
    return results
  }

  /** Kabul edilen istek platformda görünene kadar kısa süre bakılır; görünmezse "bekliyor" kalır. */
  private async verify(outcome: Map<string, SetOnSaleResult>, onSale: boolean) {
    for (let attempt = 0; attempt < VERIFY_ATTEMPTS; attempt += 1) {
      const waiting = Array.from(outcome).filter(([, result]) => !result.error)
      if (waiting.length === 0) return
      await new Promise((resolve) => setTimeout(resolve, this.verifyPause))
      const listings = await this.list(true).catch(() => null)
      if (!listings) return
      const live = new Map(listings.map((listing) => [listing.key, listing.onSale]))
      waiting.forEach(([key, result]) => { result.pending = live.get(key) !== onSale })
      if (waiting.every(([, result]) => !result.pending)) return
    }
  }

  /** Eşleştirme için en benzer ilanlar; query verilirse arama sonucu */
  async candidates(productId: string, query: string): Promise<{ candidates: ListingCandidate[] }> {
    const [[product], listings] = await Promise.all([this.products([productId]), this.list()])
    if (!product) throw new OrderActionError("Ürün bulunamadı")

    const suggest = createProductSuggester(listings.map((listing) => ({
      id: listing.key, name: listing.title, barcode: listing.barcodes[0] ?? listing.key, listing,
    })))
    const found = query ? suggest(query).slice(0, SEARCH_LIMIT) : suggest(product.name, product.barcode).slice(0, TOP_COUNT)
    return {
      candidates: found.map(({ product: { listing } }) => ({
        key: listing.key, title: listing.title, price: listing.price, imageUrl: listing.imageUrl, onSale: listing.onSale,
      })),
    }
  }

  /** key null: ürün bu platformda satılmıyor, undefined: elle eşleştirmeyi kaldır */
  async link(productId: string, key: string | null | undefined, userId: string): Promise<ListingState> {
    const [product] = await this.products([productId])
    if (!product) throw new OrderActionError("Ürün bulunamadı")
    if (key === undefined) {
      await this.linkRef(productId).delete()
    } else {
      if (key !== null && !(await this.list()).some((listing) => listing.key === key)) {
        throw new OrderActionError("Seçilen ürün platformda bulunamadı")
      }
      const link: ListingLink = { productId, platform: this.platform, keys: key === null ? [] : [key] }
      await this.linkRef(productId).set({ ...link, userId, updatedAt: FieldValue.serverTimestamp() })
    }
    return (await this.status([productId]))[productId]
  }
}
