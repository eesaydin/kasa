import { contentKeyOf, customerNameOf, num, round, type NormalizedOrder, type OnlineOrderLine } from "./core.ts"

/** Paketin artık geçerli olmadığı durumlar. UnPacked: paket bölündü, yerine yeni id geldi. */
const REVERSED_STATUSES = ["Cancelled", "UnSupplied", "UnPacked"]

function lineWeightKg(product: any): number | null {
  if (!product?.weight || product.saleUnitValue == null) return null
  const value = num(product.saleUnitValue)
  const unit = String(product.saleUnitType || "").toLowerCase()
  if (value <= 0) return null
  if (unit === "gr" || unit === "g") return round(value / 1000, 3)
  if (unit === "kg") return round(value, 3)
  return null
}

/**
 * orderDate bazı yanıtlarda 3 saat ileri (GMT+3 kaydırılmış) gelebiliyor. Sipariş,
 * son değişikliğinden veya şu andan sonra verilmiş olamayacağı için en erkeni alınır.
 */
function orderTime(raw: any, now: Date): Date {
  const created = num(raw.createdDate) || num(raw.packageCreationDate) || num(raw.orderDate)
  const candidates = [created, num(raw.lastModifiedDate), now.getTime()].filter((time) => time > 0)
  return new Date(Math.min(...candidates))
}

export function normalizeTgoPackage(raw: any, now = new Date()): NormalizedOrder | null {
  if (!raw?.id) return null

  const lines: OnlineOrderLine[] = []
  for (const line of raw.lines || []) {
    const items = (line.items || []).filter((item: any) => !item.isCancelled)
    if (items.length === 0) continue

    const gross = items.reduce((sum: number, item: any) => {
      // price: satıcı promosyonu düşülmüş, kupon düşülmemiş tutar. Kuponun satıcı payını biz düşüyoruz.
      const sellerCoupons = (item.coupons || []).reduce(
        (total: number, coupon: any) => total + num(coupon?.amount?.seller),
        0
      )
      return sum + Math.max(0, num(item.price) - sellerCoupons)
    }, 0)

    const name = String(line.product?.productSaleName || line.product?.name || "İsimsiz ürün")
    lines.push({
      // Barkodsuz ürünler birbirine karışmasın diye adıyla tanınır.
      barcode: String(line.barcode || "").trim() || `ad:${name}`,
      name,
      itemCount: items.length,
      weightKg: lineWeightKg(line.product),
      gross: round(gross),
    })
  }

  const status = String(raw.packageStatus || "")
  return {
    platform: "trendyol",
    packageId: String(raw.id),
    orderNumber: String(raw.orderNumber || raw.orderId || raw.id),
    customerName: customerNameOf(raw.customer?.firstName, raw.customer?.lastName),
    status,
    phase: REVERSED_STATUSES.includes(status) ? "reversed" : status === "Returned" ? "returned" : "active",
    orderedAt: orderTime(raw, now),
    lines,
    gross: round(lines.reduce((sum, line) => sum + line.gross, 0)),
    customerPaid: null,
    contentKey: contentKeyOf(lines),
  }
}
