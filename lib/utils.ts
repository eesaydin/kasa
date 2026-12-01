import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Kar marjı hesaplar (Profit Margin)
 * Formül: (Satış Fiyatı - Alış Fiyatı) / Satış Fiyatı × 100
 *
 * @param salePrice - Satış fiyatı
 * @param cost - Alış fiyatı/Maliyet
 * @returns Kar marjı yüzdesi
 */
export function calculateProfitMargin(salePrice: number, cost: number): number {
  if (salePrice <= 0) return 0
  const profit = salePrice - cost
  return (profit / salePrice) * 100
}

/**
 * Markup/ROI hesaplar (Return on Investment / Fiyat Artış Oranı)
 * Formül: (Satış Fiyatı - Alış Fiyatı) / Alış Fiyatı × 100
 *
 * @param salePrice - Satış fiyatı
 * @param cost - Alış fiyatı/Maliyet
 * @returns Markup yüzdesi
 */
export function calculateMarkup(salePrice: number, cost: number): number {
  if (cost <= 0) return 0
  const profit = salePrice - cost
  return (profit / cost) * 100
}
