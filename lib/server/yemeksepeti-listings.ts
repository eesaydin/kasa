import type { Listing } from "../online-listings/core.ts"
import type { ListingClient } from "./online-listings.ts"
import { PlatformApiError } from "./platform-api-error.ts"
import { getYemeksepetiToken, type YemeksepetiApiConfig } from "./yemeksepeti-client.ts"

// Yemeksepeti kataloğunu listeler, ürünleri satışa açar ve kapatır (yalnızca sunucu).

const PAGE_SIZE = 500
const MAX_PAGES = 10

const textOf = (value: any): string =>
  typeof value === "string" ? value : value && typeof value === "object" ? textOf(value.tr_TR ?? Object.values(value)[0]) : ""

export function normalizeYemeksepetiListing(raw: any): Listing {
  const image = raw.images?.[0]
  return {
    key: String(raw.sku),
    barcodes: (raw.barcodes || []).map(String),
    title: textOf(raw.title) || "İsimsiz ürün",
    price: Number(raw.price || 0),
    imageUrl: (typeof image === "string" ? image : image?.url) || null,
    onSale: raw.active === true,
    quantity: null,
  }
}

export function createYemeksepetiListingClient(config: YemeksepetiApiConfig, fetchFn: typeof fetch = fetch): ListingClient {
  const catalog = `${config.baseUrl}/v2/chains/${encodeURIComponent(config.chainId)}/vendors/${encodeURIComponent(config.vendorId)}/catalog`

  const request = async (query: string, init: RequestInit = {}) => {
    const token = await getYemeksepetiToken(config, fetchFn)
    const response = await fetchFn(`${catalog}${query}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "Content-Type": "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    })
    if (!response.ok) {
      throw new PlatformApiError(
        response.status === 401 || response.status === 403
          ? "Yemeksepeti bu işleme izin vermedi."
          : `Yemeksepeti işlemi yapamadı (hata ${response.status}).`
      )
    }
    return response.json()
  }

  return {
    async list() {
      const page = async (index: number) => {
        const body = await request(`?${new URLSearchParams({ page: String(index), page_size: String(PAGE_SIZE) })}`)
        if (!Array.isArray(body?.products)) throw new PlatformApiError("Yemeksepeti ürün listesi okunamadı.")
        return body
      }
      const first = await page(1)
      const total = Number(first.total_pages || 0)
      if (total > MAX_PAGES) throw new PlatformApiError("Yemeksepeti çok fazla ürün döndürdü.")
      const rest = await Promise.all(Array.from({ length: Math.max(0, total - 1) }, (_, offset) => page(offset + 2)))
      return [first, ...rest].flatMap((body) => body.products).filter((product: any) => product?.sku).map(normalizeYemeksepetiListing)
    },
    openBlocker: () => null,
    async setOnSale(listings, onSale) {
      // İstek kuyruğa alınır. Ürün bazındaki sonuç yalnızca katalogdan görülebilir.
      await request("", { method: "PUT", body: JSON.stringify({ products: listings.map(({ key }) => ({ sku: key, active: onSale })) }) })
      return new Map(listings.map(({ key }) => [key, { error: null, pending: true }]))
    },
  }
}
