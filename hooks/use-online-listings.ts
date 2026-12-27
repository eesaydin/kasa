"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type { ListingChangeResult, ListingState, ProductListings } from "@/lib/online-listings/core"
import { onlineListingsRequest } from "@/lib/online-orders/api"
import { PLATFORMS, type OnlinePlatform } from "@/lib/online-orders/platforms"

export const LISTING_PLATFORMS = Object.keys(PLATFORMS) as OnlinePlatform[]
const CHUNK = 50

/** Aynı ürün hem sayfada hem pencerede açık olabilir; biri değiştirince diğeri de yenilenir. */
const watchers = new Set<(platform: OnlinePlatform, productIds: string[]) => void>()

const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Platforma ulaşılamadı")
const cellKey = (productId: string, platform: OnlinePlatform) => `${platform}:${productId}`

/** Bir platformdaki durumlar; platform bağlı değilse null */
export async function fetchListingStates(platform: OnlinePlatform, productIds: string[]): Promise<Record<string, ListingState> | null> {
  const states: Record<string, ListingState> = {}
  for (let start = 0; start < productIds.length; start += CHUNK) {
    const result = await onlineListingsRequest<{ configured: boolean; products?: Record<string, ListingState> }>({
      action: "status", platform, productIds: productIds.slice(start, start + CHUNK),
    })
    if (!result.configured) return null
    Object.assign(states, result.products)
  }
  return states
}

/** Ürünlerin satışını değiştirir; ulaşılamazsa her ürün için hatayı döner. */
export async function changeListings(platform: OnlinePlatform, ids: string[], onSale: boolean): Promise<Array<Omit<ListingChangeResult, "state"> & { state?: ListingState }>> {
  const results: ListingChangeResult[] = []
  for (let start = 0; start < ids.length; start += CHUNK) {
    try {
      const response = await onlineListingsRequest<{ results: ListingChangeResult[] }>({
        action: "change", platform, changes: ids.slice(start, start + CHUNK).map((productId) => ({ productId, onSale })),
      })
      results.push(...response.results)
    } catch (error) {
      // Önceki parçalar uygulandı; yalnızca kalanlar başarısız sayılır.
      return [...results, ...ids.slice(start).map((productId) => ({ productId, platform, onSale, error: messageOf(error) }))]
    }
  }
  return results
}

export function useOnlineListings(productIds: string[]) {
  const [listings, setListings] = useState<Record<string, ProductListings>>({})
  /** Bağlı olmayan platformlar hiç gösterilmez */
  const [platforms, setPlatforms] = useState<OnlinePlatform[]>(LISTING_PLATFORMS)
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set())
  const [errors, setErrors] = useState<Record<string, string>>({})
  const idsKey = productIds.join("|")
  const runRef = useRef(0)

  const setState = useCallback((platform: OnlinePlatform, productId: string, state: ListingState) => {
    setListings((current) => ({ ...current, [productId]: { ...current[productId], [platform]: state } }))
  }, [])

  const load = useCallback(async (platform: OnlinePlatform) => {
    const run = runRef.current
    const ids = idsKey ? idsKey.split("|") : []
    if (ids.length === 0) return
    try {
      const states = await fetchListingStates(platform, ids)
      if (run !== runRef.current) return
      if (!states) setPlatforms((current) => current.filter((item) => item !== platform))
      else ids.forEach((id) => setState(platform, id, states[id] ?? { status: "error", error: "Ürün bulunamadı" }))
    } catch (error) {
      if (run === runRef.current) ids.forEach((id) => setState(platform, id, { status: "error", error: messageOf(error) }))
    }
  }, [idsKey, setState])

  useEffect(() => {
    runRef.current += 1
    setListings({})
    setErrors({})
    setPlatforms(LISTING_PLATFORMS)
    LISTING_PLATFORMS.forEach(load)
    return () => {
      runRef.current += 1
    }
  }, [load])

  const watcherRef = useRef<((platform: OnlinePlatform, changed: string[]) => void) | null>(null)
  useEffect(() => {
    const ids = idsKey.split("|")
    const watcher = (platform: OnlinePlatform, changed: string[]) => {
      if (changed.some((id) => ids.includes(id))) load(platform)
    }
    watcherRef.current = watcher
    watchers.add(watcher)
    return () => {
      watchers.delete(watcher)
    }
  }, [idsKey, load])

  const announce = useCallback((platform: OnlinePlatform, changed: string[]) => {
    watchers.forEach((watcher) => watcher !== watcherRef.current && watcher(platform, changed))
  }, [])

  const onLinked = useCallback((platform: OnlinePlatform, productId: string, state: ListingState) => {
    setState(platform, productId, state)
    announce(platform, [productId])
  }, [setState, announce])

  const change = useCallback(async (platform: OnlinePlatform, ids: string[], onSale: boolean) => {
    const run = runRef.current
    const keys = ids.map((id) => cellKey(id, platform))
    setBusy((current) => new Set([...current, ...keys]))
    setErrors((current) => Object.fromEntries(Object.entries(current).filter(([key]) => !keys.includes(key))))

    const results = await changeListings(platform, ids, onSale)
    if (run === runRef.current) {
      results.forEach(({ productId, error, state }) => {
        if (error) setErrors((current) => ({ ...current, [cellKey(productId, platform)]: error }))
        if (state) setState(platform, productId, state)
      })
    }
    setBusy((current) => new Set([...current].filter((key) => !keys.includes(key))))
    announce(platform, ids)
  }, [announce, setState])

  return {
    listings,
    platforms,
    change,
    onLinked,
    retry: load,
    isBusy: (productId: string, platform: OnlinePlatform) => busy.has(cellKey(productId, platform)),
    anyBusy: busy.size > 0,
    errorOf: (productId: string, platform: OnlinePlatform) => errors[cellKey(productId, platform)] ?? null,
  }
}
