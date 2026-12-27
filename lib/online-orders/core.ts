import type { SaleItem } from "../../types/index.ts"
import type { OnlinePlatform } from "./platforms.ts"

// Platformlardan gelen siparişleri panelin satış modeline çeviren ortak saf fonksiyonlar.

export type OnlineOrderState = "pending" | "recorded" | "cancelled" | "dismissed"
/** active: satış geçerli, reversed: sipariş iptal, returned: ürün müşteriye/kuryeye çıktıktan sonra geri çevrildi */
export type OrderPhase = "active" | "reversed" | "returned"

export interface OnlineOrderLine {
  barcode: string
  /** Platform aynı ürün için birden fazla barkod verdiyse diğerleri */
  otherBarcodes?: string[]
  name: string
  itemCount: number
  /** Gramajlı ürünlerde tek kalemin kg karşılığı, diğerlerinde null */
  weightKg: number | null
  /** Satıcının payına düşen kuponlar düşülmüş platform tutarı */
  gross: number
}

export interface NormalizedOrder {
  platform: OnlinePlatform
  packageId: string
  orderNumber: string
  customerName: string | null
  /** Platformun kendi durum adı */
  status: string
  phase: OrderPhase
  orderedAt: Date
  lines: OnlineOrderLine[]
  gross: number
  /** Sipariş genelinde indirim varsa müşterinin ödediği tutar, yoksa null */
  customerPaid: number | null
  contentKey: string
}

export interface ProductLike {
  id: string
  name: string
  unit?: string
  averageCost?: number
}

/** Daha önce onaylanmış barkod eşleşmesi */
export interface ProductLink {
  productId: string
  /** Platformdaki 1 kalemin paneldeki karşılığı. null: ürün eşleşir, miktar normal kuralla bulunur */
  unitsPerItem: number | null
}

/** Sipariş satırının paneldeki karşılığı; miktar kesin bilinemiyorsa null */
export interface LineMatch {
  productId: string
  quantity: number | null
}

/** Onay ekranının ihtiyaç duyduğu sipariş bilgisi */
export interface OnlineOrder {
  id: string
  platform: OnlinePlatform
  packageId: string
  orderNumber: string
  customerName: string | null
  state: OnlineOrderState
  orderedAt: number
  lines: OnlineOrderLine[]
  /** lines ile aynı sırada; null: ürünü kullanıcı seçecek */
  matches: Array<LineMatch | null>
  gross: number
  customerPaid: number | null
  contentKey: string
  notice: string | null
  saleId: string | null
}

/** Sesle duyurulacak yeni sipariş var mı? known, ekranda daha önce görülenler; ilk yüklemede null. */
export const hasNewPendingOrder = (known: ReadonlySet<string> | null, orders: Array<Pick<OnlineOrder, "id" | "state">>) =>
  known !== null && orders.some((order) => order.state === "pending" && !known.has(order.id))

export const round = (value: number, digits = 2) => Number(value.toFixed(digits))
export const num = (value: unknown) => {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) ? parsed : 0
}

/** Sipariş içeriğinin değişip değişmediğini anlamak için kısa özet */
export const contentKeyOf = (lines: OnlineOrderLine[]) =>
  lines
    .map((line) => `${line.barcode}:${line.itemCount}:${line.weightKg ?? ""}:${line.gross}`)
    .sort()
    .join("|")

/** Platformlar adı "***" diye gizleyebiliyor; gizli parçalar ad sayılmaz. */
export const customerNameOf = (...parts: unknown[]) =>
  parts.map((part) => String(part ?? "").trim()).filter((part) => /[^*\s]/.test(part)).join(" ") || null

/** Panelde stoktan düşecek miktar. Birimi kesin bilinemeyen satırlar null döner. */
export function resolveQuantity(line: OnlineOrderLine, product: Pick<ProductLike, "unit">, link?: ProductLink): number | null {
  if (link?.unitsPerItem) return round(line.itemCount * link.unitsPerItem, 3)
  if (product.unit === "kg") {
    return line.weightKg === null ? null : round(line.itemCount * line.weightKg, 3)
  }
  return line.weightKg === null ? line.itemCount : null
}

/**
 * Onaylanan satırları satış kalemlerine çevirir. Net tutar (komisyon sonrası kasaya giren),
 * satırların platform tutarına göre paylaştırılır; kuruş farkı en büyük kaleme eklenir.
 */
export function buildSaleItems(lines: OnlineOrderLine[], chosen: Array<{ product: ProductLike; quantity: number }>, net: number): SaleItem[] {
  const gross = lines.reduce((sum, line) => sum + line.gross, 0)
  const byProduct = new Map<string, SaleItem>()

  lines.forEach((line, index) => {
    const { product, quantity } = chosen[index]
    const share = gross > 0 ? line.gross / gross : 1 / lines.length
    const current = byProduct.get(product.id)
    byProduct.set(product.id, {
      productId: product.id,
      productName: product.name,
      quantity: round((current?.quantity || 0) + quantity, 3),
      unitPrice: 0,
      unitCost: num(product.averageCost),
      subtotal: round((current?.subtotal || 0) + net * share),
    })
  })

  const items = Array.from(byProduct.values())
  const largest = items.reduce((best, item) => (item.subtotal > best.subtotal ? item : best))
  largest.subtotal = round(largest.subtotal + net - items.reduce((sum, item) => sum + item.subtotal, 0))
  items.forEach((item) => {
    item.unitPrice = item.subtotal / item.quantity
  })
  return items
}
