import { FieldValue, type Firestore } from "firebase-admin/firestore"
import {
  stateOfListings,
  type Catalog, type CatalogListing, type Listing, type ListingChange, type ListingChangeResult, type ListingLinks,
  type ListingState, type ManualLink,
} from "../online-listings/core.ts"
import { codeKey, codesOf, matchListings, relink } from "../online-listings/matching.ts"
import type { OnlinePlatform } from "../online-orders/platforms.ts"
import { LISTING_LINKS, OrderActionError, PRODUCT_LINKS, barcodeForms, idOf, isActive } from "./online-orders.ts"
import { PlatformApiError } from "./platform-api-error.ts"

export const LISTING_CHANGES = "online_listing_changes"

const CACHE_MS = 15_000
/** Yemeksepeti değişikliğin uygulanmasının 15 dakikayı bulabileceğini söylüyor. */
const SETTLE_MS = 20 * 60_000
const VERIFY_ATTEMPTS = 3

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

type ProductInfo = { id: string; name: string; barcode: string }

const messageOf = (error: unknown) =>
  error instanceof PlatformApiError || error instanceof OrderActionError ? error.message : "Platforma ulaşılamadı."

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

  private toManualLink = (data: any): ManualLink => ({ productId: data.productId, keys: data.keys ?? [], excluded: data.excluded ?? null })

  /** Verilen ürünleri (ve seçilen ilanları) ilgilendiren bağlar; bütün kayıtları okumamak için tek tek aranır. */
  private async linksFor(products: ProductInfo[], listings: Listing[], chosen: string[] = []): Promise<ListingLinks> {
    const orderLinks = this.db.collection(PRODUCT_LINKS)
    const prefix = idOf(this.platform, "")
    const own = (await Promise.all(products.map((product) => this.linkRef(product.id).get()))).flatMap((doc) => (doc.exists ? [this.toManualLink(doc.data())] : []))

    const keys = new Set([...chosen, ...own.flatMap((link) => link.keys)])
    const barcodes = new Set(products.map((product) => product.barcode).filter(Boolean).map(codeKey))
    const relevant = listings.filter((listing) => keys.has(listing.key) || codesOf(listing).some((code) => barcodes.has(code)))

    const [ordersByProduct, ordersByCode, linksByKey] = await Promise.all([
      Promise.all(products.map((product) => orderLinks.where("productId", "==", product.id).get())),
      Promise.all(barcodeForms(relevant.flatMap((listing) => [...listing.barcodes, listing.key])).map((code) =>
        orderLinks.doc(idOf(this.platform, encodeURIComponent(code))).get())),
      Promise.all(relevant.map((listing) => this.db.collection(LISTING_LINKS).where("keys", "array-contains", listing.key).get())),
    ])
    const orders = new Map([...ordersByProduct.flatMap((result) => result.docs), ...ordersByCode.filter((doc) => doc.exists)]
      .filter((doc) => doc.id.startsWith(prefix))
      .map((doc) => [doc.id, { code: decodeURIComponent(doc.id.slice(prefix.length)), productId: doc.data()!.productId as string }]))
    const manual = new Map(own.map((link) => [link.productId, link]))
    linksByKey.flatMap((result) => result.docs).filter((doc) => doc.data().platform === this.platform)
      .forEach((doc) => manual.set(doc.data().productId, this.toManualLink(doc.data())))
    return { manual: Array.from(manual.values()), orders: Array.from(orders.values()) }
  }

  /** İlanlara, gönderilmiş ama platformda henüz görünmeyen değişiklikleri ekler. */
  private async describe(listings: Listing[], now = Date.now()): Promise<CatalogListing[]> {
    const recent = (await this.db.collection(LISTING_CHANGES).where("at", ">", now - SETTLE_MS).get()).docs
      .map((doc) => doc.data()).filter((change) => change.platform === this.platform)
    const changes = new Map(recent.map((change) => [change.key as string, change.onSale as boolean]))
    return listings.map((listing) => {
      const wanted = changes.get(listing.key)
      // Platform isteği henüz uygulamadıysa eski durumu göstermek "olmadı" sanılmasına yol açar.
      const pending = wanted !== undefined && wanted !== listing.onSale
      return { ...listing, onSale: pending ? wanted : listing.onSale, pending, blocked: this.client.openBlocker(listing) }
    })
  }

  async status(productIds: string[]): Promise<Record<string, ListingState>> {
    try {
      const [products, raw] = await Promise.all([this.products(productIds), this.list()])
      const [listings, links] = await Promise.all([this.describe(raw), this.linksFor(products, raw)])
      const matches = matchListings(products, listings, links)
      return Object.fromEntries(products.map(({ id }): [string, ListingState] => {
        const match = matches.get(id)
        if (match === null) return [id, { status: "notSold" }]
        return [id, match ? stateOfListings(match) : { status: "unmatched" }]
      }))
    } catch (error) {
      console.error(`${this.platform} listings failed:`, error)
      return Object.fromEntries(productIds.map((id) => [id, { status: "error", error: messageOf(error) }]))
    }
  }

  /** Platformdaki bütün ilanlar ve kayıtlı bütün eşleştirmeler */
  async catalog(): Promise<Catalog> {
    const prefix = idOf(this.platform, "")
    const [listings, manual, orders] = await Promise.all([
      this.list().then((raw) => this.describe(raw)),
      this.db.collection(LISTING_LINKS).where("platform", "==", this.platform).get(),
      this.db.collection(PRODUCT_LINKS).get(),
    ])
    return {
      listings,
      links: {
        manual: manual.docs.map((doc) => this.toManualLink(doc.data())),
        orders: orders.docs.filter((doc) => doc.id.startsWith(prefix))
          .map((doc) => ({ code: decodeURIComponent(doc.id.slice(prefix.length)), productId: doc.data().productId })),
      },
    }
  }

  async change(changes: ListingChange[], userId: string): Promise<ListingChangeResult[]> {
    const results: Array<Omit<ListingChangeResult, "state">> = []
    try {
      const [products, listings] = await Promise.all([this.products(changes.map((change) => change.productId)), this.list(true)])
      const matches = matchListings(products, listings, await this.linksFor(products, listings))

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
      results.splice(0, results.length, ...changes.map((change) => ({ ...change, error: messageOf(error) })))
    }
    const states = await this.status(changes.map((change) => change.productId))
    return results.map((result) => ({ ...result, state: states[result.productId] ?? { status: "error", error: "Ürün bulunamadı" } }))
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

  /** keys boş: ürün bu platformda satılmıyor, null: elle eşleştirmeyi kaldır */
  async link(productId: string, keys: string[] | null, userId: string, rejected: string[] = []): Promise<ListingState> {
    const [[product], listings] = await Promise.all([this.products([productId]), this.list()])
    if (!product) throw new OrderActionError("Ürün bulunamadı")
    const byKey = new Map(listings.map((listing) => [listing.key, listing]))
    if (keys?.some((key) => !byKey.has(key))) throw new OrderActionError("Seçilen ürün platformda bulunamadı")

    const links = await this.linksFor([product], listings, keys ?? [])
    const next = relink(product, keys, listings, links, rejected)
    const batch = this.db.batch()
    next.manual.filter((link) => !links.manual.includes(link)).forEach((link) => batch.set(this.linkRef(link.productId), {
      ...link,
      platform: this.platform,
      // Sipariş geldiğinde ürün bu barkodlardan bulunur.
      codes: Array.from(new Set(link.keys.flatMap((key) => (byKey.has(key) ? codesOf(byKey.get(key)!) : [key])))),
      userId,
      updatedAt: FieldValue.serverTimestamp(),
    }))
    links.manual.filter(({ productId: id }) => !next.manual.some((link) => link.productId === id)).forEach((link) => batch.delete(this.linkRef(link.productId)))
    links.orders.filter((order) => !next.orders.includes(order)).forEach(({ code }) =>
      batch.delete(this.db.collection(PRODUCT_LINKS).doc(idOf(this.platform, encodeURIComponent(code)))))
    await batch.commit()
    return (await this.status([productId]))[productId]
  }
}
