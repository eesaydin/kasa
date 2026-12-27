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

/** Eşleştirme ve kontrol ekranlarının kullandığı ilan; onSale, gönderilmiş ama henüz uygulanmamış değişikliği de yansıtır */
export interface CatalogListing extends Listing {
  pending: boolean
  /** Satışa açılamıyorsa nedeni */
  blocked: string | null
}

/** Kullanıcının elle yaptığı eşleştirme */
export interface ManualLink {
  productId: string
  /** Bağlı ilanlar; boşsa ürün bu platformda satılmıyor */
  keys: string[]
  /** Kullanıcının "bu ürün değil" dedikleri. null: yalnızca keys geçerli (eski kayıt) */
  excluded: string[] | null
}

export interface ListingLinks {
  manual: ManualLink[]
  /** Sipariş onayında öğrenilen barkod → ürün eşleşmeleri */
  orders: Array<{ code: string; productId: string }>
}

export interface Catalog {
  listings: CatalogListing[]
  links: ListingLinks
}

/** Bir panel ürününün bir platformdaki durumu. Ürünün orada birden fazla ilanı (renk, tat) olabilir. */
export type ListingState =
  | {
      status: "matched"
      /** En az bir ilanı satışta */
      onSale: boolean
      titles: string[]
      open: number
      /** Kapalı olup açılabilecek ilan sayısı */
      openable: number
      /** Platform değişikliği henüz uygulamadı */
      pending: boolean
      /** Açılamıyorsa nedeni */
      blocked: string | null
    }
  | { status: "unmatched" }
  | { status: "notSold" }
  | { status: "error"; error: string }

export type ProductListings = Partial<Record<OnlinePlatform, ListingState>>

export interface ListingChange {
  productId: string
  platform: OnlinePlatform
  onSale: boolean
}

export interface ListingChangeResult extends ListingChange {
  error: string | null
  /** Değişiklikten sonraki durum */
  state: ListingState
}

/** İlanların ortak durumu */
export function stateOfListings(listings: CatalogListing[]): Extract<ListingState, { status: "matched" }> {
  const open = listings.filter((listing) => listing.onSale).length
  return {
    status: "matched",
    onSale: open > 0,
    titles: listings.map((listing) => listing.title),
    open,
    openable: listings.filter((listing) => !listing.onSale && !listing.blocked).length,
    pending: listings.some((listing) => listing.pending),
    blocked: open === 0 && listings.every((listing) => listing.blocked) ? listings[0].blocked : null,
  }
}

/** Stok girişinden sonra açma sorusu yalnızca gerçekten açılabilecek bir ilan kapalıysa sorulur. */
export const canBeReopened = (listings: ProductListings | undefined) =>
  Object.values(listings ?? {}).some((state) => state.status === "matched" && !state.onSale && !state.blocked)
