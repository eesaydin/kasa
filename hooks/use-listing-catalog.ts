"use client"

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react"
import { useProductsContext } from "@/contexts/products-context"
import type { Catalog, ListingState } from "@/lib/online-listings/core"
import { createMatcher, relink, type MatchableProduct } from "@/lib/online-listings/matching"
import { onlineListingsRequest } from "@/lib/online-orders/api"
import type { OnlinePlatform } from "@/lib/online-orders/platforms"

const FRESH_MS = 60_000

interface Entry {
  /** null: platform bağlı değil */
  catalog?: Catalog | null
  error: string | null
  loading: boolean
  at: number
}

// Kontrol sayfası ile üstünde açılan eşleştirme penceresi aynı listeyi paylaşır.
const EMPTY: Entry = { error: null, loading: false, at: 0 }
const entries = new Map<OnlinePlatform, Entry>()
const listeners = new Set<() => void>()

const read = (platform: OnlinePlatform) => entries.get(platform) ?? EMPTY
function write(platform: OnlinePlatform, change: Partial<Entry>) {
  entries.set(platform, { ...read(platform), ...change })
  listeners.forEach((listener) => listener())
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

async function load(platform: OnlinePlatform) {
  if (read(platform).loading) return
  write(platform, { loading: true, error: null })
  try {
    const result = await onlineListingsRequest<{ configured: boolean; catalog?: Catalog }>({ action: "catalog", platform })
    write(platform, { catalog: result.catalog ?? null, loading: false, at: Date.now() })
  } catch (error) {
    write(platform, { loading: false, error: error instanceof Error ? error.message : "Ürünler alınamadı" })
  }
}

/** Seçilen ilanları ürüne bağlar. keys boş: burada satılmıyor, null: eşleştirmeyi geri al, rejected: önerilip seçilmeyenler */
export async function linkListings(platform: OnlinePlatform, product: MatchableProduct, keys: string[] | null, rejected: string[] = []): Promise<ListingState> {
  const { state } = await onlineListingsRequest<{ state: ListingState }>({ action: "link", platform, productId: product.id, keys, rejected })
  const { catalog } = read(platform)
  // Bütün listeyi yeniden indirmemek için sunucunun yaptığı değişiklik burada da uygulanır.
  if (catalog) write(platform, { catalog: { ...catalog, links: relink(product, keys, catalog.listings, catalog.links, rejected) } })
  return state
}

/** Platformun bütün ilanları ve panel ürünleriyle eşleşmeleri */
export function useListingCatalog(platform: OnlinePlatform) {
  const { products, loading: productsLoading } = useProductsContext()
  const { catalog, error, loading } = useSyncExternalStore(subscribe, () => read(platform), () => EMPTY)

  useEffect(() => {
    if (Date.now() - read(platform).at > FRESH_MS) load(platform)
  }, [platform])

  const matcher = useMemo(() => (catalog && !productsLoading ? createMatcher(products, catalog) : null), [catalog, products, productsLoading])
  return {
    products,
    matcher,
    configured: catalog !== null,
    loading,
    error,
    reload: useCallback(() => load(platform), [platform]),
  }
}
