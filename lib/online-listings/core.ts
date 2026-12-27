import type { OnlinePlatform } from "../online-orders/platforms.ts"

// Paneldeki ürünlerin platformlardaki ilanlarını açıp kapatmak için ortak tipler.

/** Platformdaki tek bir ürün ilanı */
export interface Listing {
  /** Platformun ürünü tanıdığı değer: Trendyol'da barkod, Yemeksepeti'nde SKU */
  key: string
  barcodes: string[]
  title: string
  price: number
  imageUrl: string | null
  /** Müşteri şu an satın alabiliyor mu */
  onSale: boolean
  /** Platformdaki stok; platform stok bildirmiyorsa null */
  quantity: number | null
}

/** Bir panel ürününün bir platformdaki durumu */
export type ListingState =
  | { status: "matched"; onSale: boolean; titles: string[]; /** Platform değişikliği henüz uygulamadı */ pending: boolean; /** Açılamıyorsa nedeni */ blocked: string | null }
  | { status: "unmatched" }
  | { status: "notSold" }
  | { status: "error"; error: string }

export type ProductListings = Partial<Record<OnlinePlatform, ListingState>>

export interface ListingCandidate {
  key: string
  title: string
  price: number
  imageUrl: string | null
  onSale: boolean
}

export interface ListingChange {
  productId: string
  platform: OnlinePlatform
  onSale: boolean
}

export interface ListingChangeResult extends ListingChange {
  error: string | null
  pending: boolean
}

/** Stok girişinden sonra açma sorusu yalnızca gerçekten açılabilecek bir ilan kapalıysa sorulur. */
export const canBeReopened = (listings: ProductListings | undefined) =>
  Object.values(listings ?? {}).some((state) => state.status === "matched" && !state.onSale && !state.blocked)
