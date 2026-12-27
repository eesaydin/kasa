import { contentKeyOf, customerNameOf, num, round, type NormalizedOrder, type OnlineOrderLine, type OrderPhase } from "./core.ts"

// Yemeksepeti Partner API siparişlerini çevirir.
// https://developer.yemeksepeti.com/api-specifications#tag/Order/operation/webhookOrder

/** Toplama bitmeden (RECEIVED) içerik kesinleşmediği için sipariş yalnızca bu durumlarda alınır. */
const FULFILLED_STATUSES = ["READY_FOR_PICKUP", "DISPATCHED", "PICKED_UP", "DELIVERED"]
/** Doküman iki yazımı da kullanıyor. */
const CANCELLED_STATUSES = ["CANCELLED", "CANCELED"]

function phaseOf(raw: any, status: string): OrderPhase | null {
  if (FULFILLED_STATUSES.includes(status)) return "active"
  if (!CANCELLED_STATUSES.includes(status)) return null
  // Kurye aldıktan sonraki iptalde ürün mağazada değildir; stok kendiliğinden geri konmaz.
  return raw.cancellation?.post_picked_up === true ? "returned" : "reversed"
}

/** 14 haneli GTIN'in başındaki sıfırları atar; kısa barkodlara dokunmaz. */
const cleanBarcode = (value: unknown) => String(value ?? "").trim().replace(/^0+(?=\d{12,13}$)/, "")

function toLine(item: any): OnlineOrderLine | null {
  if (item?.status === "NOT_FOUND" || item?.status === "REPLACED") return null
  // pricing: toplanan miktar ve tutar. original_pricing müşterinin ilk istediğidir, kullanılmaz.
  const pricing = item?.pricing ?? {}
  const weighed = pricing.pricing_type === "KG"
  const weightKg = weighed ? round(num(pricing.weight), 3) : null
  const itemCount = weighed ? 1 : num(pricing.quantity)
  if (itemCount <= 0 || weightKg === 0) return null

  const name = String(item.name || "İsimsiz ürün")
  const [barcode, ...otherBarcodes] = Array.from(
    new Set([item.barcode].flat().map(cleanBarcode).filter(Boolean))
  )
  return {
    // Barkod gelmezse mağazanın kendi ürün kodu, o da yoksa ad kullanılır.
    barcode: barcode || String(item.sku ?? "").trim() || `ad:${name}`,
    ...(otherBarcodes.length > 0 ? { otherBarcodes } : {}),
    name,
    itemCount,
    weightKg,
    gross: round(Math.max(0, num(pricing.total_price))),
  }
}

/** Ürün indirimleri satıra yansımamışsa satırları, indirim düşülmüş ara toplama oranlar. */
function applySubTotal(lines: OnlineOrderLine[], subTotal: number): OnlineOrderLine[] {
  const total = round(lines.reduce((sum, line) => sum + line.gross, 0))
  if (subTotal <= 0 || subTotal >= total) return lines
  const scaled = lines.map((line) => ({ ...line, gross: round((line.gross * subTotal) / total) }))
  const largest = scaled.reduce((best, line) => (line.gross > best.gross ? line : best))
  largest.gross = round(largest.gross + subTotal - scaled.reduce((sum, line) => sum + line.gross, 0))
  return scaled
}

function orderTime(raw: any, now: Date): Date {
  const created = Date.parse(raw.sys?.created_at ?? "")
  return new Date(Math.min(Number.isNaN(created) ? now.getTime() : created, now.getTime()))
}

/** Panelin işine yaramayan (henüz hazırlanmamış veya bozuk) siparişte null döner. */
export function normalizeYemeksepetiOrder(raw: any, now = new Date()): NormalizedOrder | null {
  const packageId = String(raw?.order_id ?? "")
  if (!/^[\w-]+$/.test(packageId)) return null
  const status = String(raw.status ?? "").toUpperCase()
  const phase = phaseOf(raw, status)
  if (!phase) return null

  const items: any[] = Array.isArray(raw.items) ? raw.items : []
  const lines = applySubTotal(
    items.map(toLine).filter((line): line is OnlineOrderLine => line !== null),
    round(num(raw.payment?.sub_total))
  )

  return {
    platform: "yemeksepeti",
    packageId,
    orderNumber: String(raw.external_order_id || raw.order_code || packageId),
    customerName: customerNameOf(raw.customer?.first_name, raw.customer?.last_name),
    status,
    phase,
    orderedAt: orderTime(raw, now),
    lines,
    gross: round(lines.reduce((sum, line) => sum + line.gross, 0)),
    customerPaid: num(raw.payment?.discount) < 0 ? round(num(raw.payment?.order_total)) : null,
    contentKey: contentKeyOf(lines),
  }
}
