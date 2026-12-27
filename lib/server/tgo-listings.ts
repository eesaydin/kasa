import type { Listing } from "../online-listings/core.ts"
import type { ListingClient, SetOnSaleResult } from "./online-listings.ts"
import { PlatformApiError } from "./platform-api-error.ts"
import { tgoHeaders, type TgoConfig } from "./tgo-client.ts"

// Uber Eats Trendyol Go market ürünlerini listeler, satışa açar ve kapatır (yalnızca sunucu).

const PAGE_SIZE = 100
const MAX_PAGES = 100
const PARALLEL = 6
const BATCH_WAIT_MS = 10_000

/**
 * Trendyol'da stoğu 0 olan ürün açılamıyor. Mağaza, stoğu orada takip etmeyip yüksek bir sayı kullanıyor.
 * 1000 yazılmaz: platform, kapatılmadan önceki stoğun (çoğunlukla 1000) bir eksiğini ve fazlasını reddediyor.
 */
const REOPEN_QUANTITY = 900

export function normalizeTgoListing(raw: any): Listing {
  const price = Number(raw.sellingPrice || 0)
  const quantity = Number(raw.quantity || 0)
  return {
    key: String(raw.barcode),
    barcodes: [String(raw.barcode)],
    title: String(raw.title || "İsimsiz ürün"),
    price,
    imageUrl: raw.images?.[0]?.url || null,
    onSale: raw.onSale === true && price > 0 && quantity > 0,
    quantity,
  }
}

export function createTgoListingClient(config: TgoConfig, fetchFn: typeof fetch = fetch, pause = 1000): ListingClient {
  const products = `/product/grocery/suppliers/${encodeURIComponent(config.supplierId)}/products`

  const request = async (path: string, init: RequestInit = {}) => {
    const response = await fetchFn(`${config.baseUrl}${path}`, {
      ...init,
      headers: { ...tgoHeaders(config), "Content-Type": "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    })
    if (!response.ok) {
      const body = await response.json().catch(() => null)
      const reason = body?.errors?.[0]?.message || body?.message
      throw new PlatformApiError(
        response.status === 401 || response.status === 403
          ? "Trendyol Go bu işleme izin vermedi. API bilgilerini kontrol edin."
          : reason ? `Trendyol Go: ${reason}` : `Trendyol Go işlemi yapamadı (hata ${response.status}).`
      )
    }
    return response.json()
  }

  let storeId: Promise<string> | null = config.storeId ? Promise.resolve(config.storeId) : null
  const getStoreId = () => {
    storeId ??= request(`/store/grocery/suppliers/${encodeURIComponent(config.supplierId)}/store-listing?page=0&size=50`).then((body) => {
      const stores = Array.isArray(body?.groceries) ? body.groceries : []
      if (stores.length !== 1) throw new PlatformApiError("Trendyol Go şubesi belirlenemedi. TGO_STORE_ID ayarını girin.")
      return String(stores[0].id)
    }).catch((error) => {
      storeId = null
      throw error
    })
    return storeId
  }

  const list = async (barcode?: string): Promise<Listing[]> => {
    const store = await getStoreId()
    const page = async (index: number) => {
      const params = new URLSearchParams({ listType: "ALL_PRODUCT", page: String(index), size: String(PAGE_SIZE) })
      if (barcode) params.set("barcode", barcode)
      const body = await request(`/product/grocery/suppliers/${encodeURIComponent(config.supplierId)}/stores/${encodeURIComponent(store)}/products?${params}`)
      // Beklenmeyen bir yanıtı "ürün yok" sanmamak için hata ver.
      if (!Array.isArray(body?.content)) throw new PlatformApiError("Trendyol Go ürün listesi okunamadı.")
      return body
    }

    const first = await page(0)
    const total = Number(first.totalPages || 0)
    if (total > MAX_PAGES) throw new PlatformApiError("Trendyol Go çok fazla ürün döndürdü.")
    const content = [...first.content]
    for (let start = 1; start < total; start += PARALLEL) {
      const indexes = Array.from({ length: Math.min(PARALLEL, total - start) }, (_, offset) => start + offset)
      for (const body of await Promise.all(indexes.map(page))) content.push(...body.content)
    }
    return content.map(normalizeTgoListing)
  }

  /** İşlem kuyruğa alınır; sonucu sorularak ürün bazındaki hatalar bulunur. */
  const submit = async (path: string, method: string, items: any[]) => {
    const { batchRequestId } = await request(`${products}/${path}`, { method, body: JSON.stringify({ items }) })
    const failures = new Map<string, string>()
    const deadline = Date.now() + BATCH_WAIT_MS
    while (batchRequestId && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, pause))
      const batch = await request(`${products}/batch-requests/${encodeURIComponent(batchRequestId)}`).catch(() => null)
      if (batch?.status !== "COMPLETED") continue
      for (const item of batch.items || []) {
        if (item.status !== "FAILED") continue
        const barcode = item.requestItem?.barcode ?? item.requestItem?.product?.barcode ?? (items.length === 1 ? items[0].barcode : "")
        failures.set(String(barcode), item.failureReasons?.join(" ") || "Trendyol Go değişikliği kabul etmedi.")
      }
      return { failures, finished: true }
    }
    return { failures, finished: false }
  }

  return {
    list: () => list(),
    openBlocker: (listing) => (listing.price > 0 ? null : "Trendyol'da fiyatı yok"),
    async setOnSale(listings, onSale) {
      const store = Number(await getStoreId())
      const results = new Map<string, SetOnSaleResult>()
      const settle = (keys: string[], outcome: { failures: Map<string, string>; finished: boolean }) =>
        keys.forEach((key) => results.set(key, { error: outcome.failures.get(key) ?? null, pending: !outcome.finished }))

      let remaining = listings
      if (onSale) {
        const empty = listings.filter((listing) => !listing.quantity)
        if (empty.length > 0) {
          const outcome = await submit("price-and-inventory", "POST", empty.map(({ key }) => ({ barcode: key, quantity: REOPEN_QUANTITY, storeId: store })))
          settle(empty.map(({ key }) => key), outcome)
          remaining = listings.filter(({ key }) => !results.get(key)?.error)
        }
      }
      if (remaining.length > 0) {
        const items = remaining.map(({ key }) => ({ barcode: key, storeId: store, ...(onSale ? {} : { saleOffReason: "SELLER_CLOSED" }) }))
        settle(remaining.map(({ key }) => key), await submit(onSale ? "sale-on" : "sale-off", "PUT", items))
      }
      return results
    },
  }
}
