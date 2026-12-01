import type { SaleChannel } from "../../types/index.ts"

/**
 * Kanallara göre komisyon oranları:
 * - POS (Mağaza): %0 komisyon (Net oran: 1.0)
 * - Yemeksepeti: %22 komisyon (Net oran: 0.78)
 * - Trendyol: %26 komisyon (Net oran: 0.74)
 * - Getir: %26 komisyon (Net oran: 0.74)
 * - Diğer Platformlar: %26 komisyon (Net oran: 0.74)
 */
export const COMMISSION_RATES: Record<SaleChannel, number> = {
  pos: 0.0,
  yemeksepeti: 0.22,
  trendyol: 0.26,
  getir: 0.26,
  other: 0.26,
}

export const NET_RATES: Record<SaleChannel, number> = {
  pos: 1.0,
  yemeksepeti: 0.78,
  trendyol: 0.74,
  getir: 0.74,
  other: 0.74,
}

/**
 * Belirtilen kanalın net çarpanını döner (örn: Yemeksepeti için 0.78, Trendyol için 0.74, POS için 1.0)
 */
export function getNetRate(channel: SaleChannel): number {
  return NET_RATES[channel] ?? 0.74
}

/**
 * Belirtilen kanalın komisyon oranını döner (örn: 0.22, 0.26, 0.0)
 */
export function getCommissionRate(channel: SaleChannel): number {
  return COMMISSION_RATES[channel] ?? 0.26
}

/**
 * Belirtilen kanalın komisyon yüzdesini tamsayı olarak döner (örn: 22, 26, 0)
 */
export function getCommissionPercentage(channel: SaleChannel): number {
  return Math.round(getCommissionRate(channel) * 100)
}

/**
 * Belirtilen kanalın net gelir yüzdesini tamsayı olarak döner (örn: 78, 74, 100)
 */
export function getNetPercentage(channel: SaleChannel): number {
  return Math.round(getNetRate(channel) * 100)
}

/**
 * Kanal etiketini döner
 */
export function getChannelLabel(channel: SaleChannel, channelNote?: string | null): string {
  switch (channel) {
    case "pos":
      return "Mağaza"
    case "trendyol":
      return "Trendyol"
    case "getir":
      return "Getir"
    case "yemeksepeti":
      return "Yemeksepeti"
    case "other":
      return channelNote?.trim() ? channelNote.trim() : "Diğer Platform"
    default:
      return "Mağaza"
  }
}

/**
 * Kanal değişiminde birim fiyatı yeni kanalın komisyon oranına göre dönüştürür.
 * Örn: POS (100 TL) -> Trendyol (74 TL)
 *      Trendyol (74 TL) -> Yemeksepeti (78 TL)
 *      Yemeksepeti (78 TL) -> POS (100 TL)
 */
export function convertUnitPriceBetweenChannels(
  price: number,
  fromChannel: SaleChannel,
  toChannel: SaleChannel
): number {
  if (fromChannel === toChannel) return price
  const fromNetRate = getNetRate(fromChannel)
  const toNetRate = getNetRate(toChannel)

  if (fromNetRate <= 0) return price

  // Önce orijinal liste fiyatına dönüştür, sonra yeni net oranı uygula
  const originalCatalogPrice = price / fromNetRate
  const newNetPrice = originalCatalogPrice * toNetRate

  return Number(newNetPrice.toFixed(2))
}

/**
 * Liste / Platform fiyatından net kasaya girecek tutarı hesaplar
 */
export function calculateNetPrice(platformPrice: number, channel: SaleChannel): number {
  const rate = getNetRate(channel)
  return Number((platformPrice * rate).toFixed(2))
}

/**
 * Net fiyattan liste / platform fiyatını hesaplar
 */
export function calculatePlatformPrice(netPrice: number, channel: SaleChannel): number {
  const rate = getNetRate(channel)
  if (rate <= 0) return netPrice
  return Number((netPrice / rate).toFixed(2))
}
