import { createHash, createHmac, timingSafeEqual } from "node:crypto"
import { PlatformApiError } from "./platform-api-error.ts"

// Yemeksepeti Partner API istemcisi (yalnızca sunucu).
// https://developer.yemeksepeti.com/api-specifications

const DEFAULT_BASE_URL = "https://yemeksepeti.partner.deliveryhero.io"
const PAGE_SIZE = 100
const MAX_PAGES = 50
const DAY_MS = 86_400_000
/** Platform en fazla 60 gün geriye izin veriyor; sınırda reddedilmemek için bir gün pay bırakılır. */
const MAX_LOOKBACK_MS = 59 * DAY_MS

export interface YemeksepetiApiConfig {
  clientId: string
  clientSecret: string
  chainId: string
  vendorId: string
  baseUrl: string
}

export interface YemeksepetiConfig {
  webhookSecret: string | null
  vendorId: string | null
  /** Anahtarlar eksikse null: siparişler yalnızca bildirimle gelir */
  api: YemeksepetiApiConfig | null
}

export function getYemeksepetiConfig(env: Record<string, string | undefined> = process.env): YemeksepetiConfig | null {
  const read = (name: string) => env[`YEMEKSEPETI_${name}`]?.trim() || null
  const webhookSecret = read("WEBHOOK_SECRET")
  const clientId = read("CLIENT_ID")
  const clientSecret = read("CLIENT_SECRET")
  const chainId = read("CHAIN_ID")
  const vendorId = read("VENDOR_ID")

  const api = clientId && clientSecret && chainId && vendorId
    ? { clientId, clientSecret, chainId, vendorId, baseUrl: (read("API_BASE_URL") ?? DEFAULT_BASE_URL).replace(/\/+$/, "") }
    : null
  return webhookSecret || api ? { webhookSecret, vendorId, api } : null
}

/**
 * Bildirimin gerçekten Yemeksepeti'nden geldiğini doğrular: gövdenin HMAC imzası (önerilen)
 * veya Authorization başlığındaki sabit anahtar. rawBody, ayrıştırılmamış gövdenin kendisi olmalı.
 */
export function isAuthenticWebhook(secret: string, rawBody: Uint8Array, headers: Headers): boolean {
  const signature = headers.get("x-dh-signature")
  if (signature !== null) {
    if (!/^[0-9a-f]{64}$/.test(signature)) return false
    return timingSafeEqual(createHmac("sha256", secret).update(rawBody).digest(), Buffer.from(signature, "hex"))
  }
  const digest = (value: string) => createHash("sha256").update(value).digest()
  return timingSafeEqual(digest(headers.get("authorization") ?? ""), digest(secret))
}

/** Zincirde başka şubeler varsa onların siparişleri bu mağazaya yazılmasın. */
export function isForVendor(raw: any, vendorId: string | null): boolean {
  return !vendorId || [raw?.client?.store_id, raw?.client?.external_partner_config_id].some((id) => String(id ?? "") === vendorId)
}

const apiError = (status: number) =>
  new PlatformApiError(
    status === 400 || status === 401 || status === 403
      ? "Yemeksepeti bilgileri kabul edilmedi. Client ID, Client Secret, Chain ID ve Vendor ID'yi kontrol edin."
      : `Yemeksepeti siparişleri alınamadı (hata ${status}).`
  )

let cachedToken: { key: string; value: string; expiresAt: number } | null = null

export async function getYemeksepetiToken(config: YemeksepetiApiConfig, fetchFn: typeof fetch): Promise<string> {
  const key = `${config.baseUrl}#${config.clientId}#${config.clientSecret}`
  if (cachedToken?.key === key && cachedToken.expiresAt > Date.now()) return cachedToken.value

  const response = await fetchFn(`${config.baseUrl}/v2/oauth/token`, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: config.clientId, client_secret: config.clientSecret }),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) throw apiError(response.status)

  const body = await response.json()
  if (typeof body?.access_token !== "string") throw apiError(502)
  cachedToken = { key, value: body.access_token, expiresAt: Date.now() + (Number(body.expires_in || 0) - 60) * 1000 }
  return cachedToken.value
}

/** since'ten beri oluşturulan siparişleri getirir; bildirimin ulaşamadığı siparişler böyle yakalanır. */
export async function fetchYemeksepetiOrders(config: YemeksepetiApiConfig, since: Date, now = new Date(), fetchFn: typeof fetch = fetch) {
  const orders: any[] = []
  // Platform saat dilimi eki olmadan UTC bekliyor.
  const utc = (time: number) => new Date(time).toISOString().slice(0, 19)

  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const token = await getYemeksepetiToken(config, fetchFn)
    const params = new URLSearchParams({
      start_time: utc(Math.max(since.getTime(), now.getTime() - MAX_LOOKBACK_MS)),
      end_time: utc(now.getTime()),
      page_size: String(PAGE_SIZE),
      page: String(page),
    })
    const response = await fetchFn(
      `${config.baseUrl}/v2/chains/${encodeURIComponent(config.chainId)}/vendors/${encodeURIComponent(config.vendorId)}/orders?${params}`,
      { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(15_000) }
    )
    if (response.status === 401) cachedToken = null
    if (!response.ok) throw apiError(response.status)

    const body = await response.json()
    // Beklenmeyen bir yanıtı "sipariş yok" sanmamak için hata ver.
    if (!Array.isArray(body?.orders)) throw apiError(502)
    orders.push(...body.orders)
    if (page >= Number(body.total_pages || 0)) return orders
  }

  throw new Error("Yemeksepeti çok fazla sipariş döndürdü, eşitleme durduruldu.")
}
