// Uber Eats Trendyol Go market API istemcisi (yalnızca sunucu).
// https://developers.tgoapps.com/docs/category/7-uber-eats-trendyol-go---market-entegrasyonu

import { PlatformApiError } from "./platform-api-error.ts"

const DEFAULT_BASE_URL = "https://api.tgoapis.com/integrator"
const PAGE_SIZE = 200
const MAX_PAGES = 20

export interface TgoConfig {
  supplierId: string
  apiKey: string
  apiSecret: string
  executorEmail: string
  storeId?: string
  baseUrl: string
}

export function getTgoConfig(env: Record<string, string | undefined> = process.env): TgoConfig | null {
  const supplierId = env.TGO_SUPPLIER_ID?.trim()
  const apiKey = env.TGO_API_KEY?.trim()
  const apiSecret = env.TGO_API_SECRET?.trim()
  const executorEmail = env.TGO_EXECUTOR_EMAIL?.trim()
  if (!supplierId || !apiKey || !apiSecret || !executorEmail) return null

  return {
    supplierId,
    apiKey,
    apiSecret,
    executorEmail,
    storeId: env.TGO_STORE_ID?.trim() || undefined,
    baseUrl: (env.TGO_API_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, ""),
  }
}

export const tgoHeaders = (config: TgoConfig) => ({
  Authorization: `Basic ${Buffer.from(`${config.apiKey}:${config.apiSecret}`).toString("base64")}`,
  "User-Agent": `${config.supplierId} - SelfIntegration`,
  "x-agentname": "SelfIntegration",
  "x-executor-user": config.executorEmail,
})

const apiError = (status: number) =>
  new PlatformApiError(
    status === 401
      ? "Trendyol Go bilgileri kabul edilmedi. Satıcı ID, API Key ve API Secret'ı kontrol edin."
      : `Trendyol Go siparişleri alınamadı (hata ${status}).`
  )

async function fetchPages(config: TgoConfig, since: Date, statuses: string[], fetchFn: typeof fetch) {
  const packages: any[] = []

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const params = new URLSearchParams({
      startDate: String(since.getTime()),
      page: String(page),
      size: String(PAGE_SIZE),
      sortDirection: "ASC",
    })
    if (config.storeId) params.set("storeId", config.storeId)
    statuses.forEach((status) => params.append("status", status))

    const response = await fetchFn(
      `${config.baseUrl}/order/grocery/suppliers/${encodeURIComponent(config.supplierId)}/packages?${params}`,
      {
        headers: tgoHeaders(config),
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      }
    )
    if (!response.ok) throw apiError(response.status)

    const body = await response.json()
    // Beklenmeyen bir yanıtı "sipariş yok" sanmamak için hata ver.
    if (!Array.isArray(body?.content)) throw apiError(502)
    packages.push(...body.content)
    if (page + 1 >= Number(body.totalPages || 0)) return packages
  }

  throw new Error("Trendyol Go çok fazla sipariş döndürdü, eşitleme durduruldu.")
}

/** İptal ve bölünmüş paketler ayrı istenir; varsayılan listede yer almayabilirler. */
export async function fetchTgoPackages(config: TgoConfig, since: Date, fetchFn: typeof fetch = fetch) {
  const active = await fetchPages(config, since, [], fetchFn)
  const reversed = await fetchPages(config, since, ["Cancelled", "UnSupplied", "UnPacked"], fetchFn)
  // Aynı paket iki listede de varsa sonra çekilen (daha güncel) kazanır.
  return Array.from(new Map([...active, ...reversed].map((item) => [String(item.id), item])).values())
}
