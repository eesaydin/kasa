import test from "node:test"
import assert from "node:assert/strict"
import { canBeReopened, type Listing } from "../lib/online-listings/core.ts"
import { OnlineListings, type ListingClient, type SetOnSaleResult } from "../lib/server/online-listings.ts"
import { createTgoListingClient } from "../lib/server/tgo-listings.ts"
import { createYemeksepetiListingClient } from "../lib/server/yemeksepeti-listings.ts"

// Firestore'un burada kullanılan kısmını bellekte taklit eder.
function fakeDb(docs: Record<string, any>) {
  const store = new Map(Object.entries(docs))
  const snap = (path: string) => ({ id: path.split("/").pop()!, exists: store.has(path), data: () => store.get(path) })
  return {
    store,
    collection: (name: string) => ({
      doc: (id: string) => ({
        get: async () => snap(`${name}/${id}`),
        set: async (data: any) => void store.set(`${name}/${id}`, data),
        delete: async () => void store.delete(`${name}/${id}`),
      }),
      where: (field: string, _op: string, value: any) => ({
        get: async () => ({ docs: [...store].filter(([path, data]) => path.startsWith(`${name}/`) && data[field] === value).map(([path]) => snap(path)) }),
      }),
    }),
  } as any
}

const listing = (key: string, overrides: Partial<Listing> = {}): Listing => ({
  key, barcodes: [key], title: `İlan ${key}`, price: 100, imageUrl: null, onSale: true, quantity: 1000, ...overrides,
})

/** applies: false ise platform isteği kabul eder ama henüz uygulamaz */
function fakeClient(listings: Listing[], { applies = true, errors = {} as Record<string, string> } = {}) {
  const calls: Array<{ keys: string[]; onSale: boolean }> = []
  const client: ListingClient = {
    list: async () => listings.map((item) => ({ ...item })),
    openBlocker: (item) => (item.price > 0 ? null : "fiyatı yok"),
    setOnSale: async (targets, onSale) => {
      calls.push({ keys: targets.map((item) => item.key), onSale })
      return new Map(targets.map(({ key }): [string, SetOnSaleResult] => {
        if (errors[key]) return [key, { error: errors[key], pending: false }]
        if (applies) listings.find((item) => item.key === key)!.onSale = onSale
        return [key, { error: null, pending: true }]
      }))
    },
  }
  return { client, calls }
}

const PRODUCTS = {
  "products/p1": { name: "Kedi Maması 15 kg", barcode: "8690000000001" },
  "products/p2": { name: "Barkodsuz Tarak", barcode: "" },
  "products/p3": { name: "Silinmiş", barcode: "8690000000003", isDeleted: true },
}
const change = (productId: string, onSale: boolean) => ({ productId, platform: "trendyol" as const, onSale })

test("ilan barkodla bulunur, baştaki sıfırlar önemsenmez", async () => {
  const { client } = fakeClient([listing("08690000000001")])
  const states = await new OnlineListings(fakeDb(PRODUCTS), "trendyol", client, 0).status(["p1", "p2", "p3"])
  assert.equal(states.p1.status, "matched")
  assert.deepEqual(states.p2, { status: "unmatched" })
  assert.equal(states.p3, undefined)
})

test("sipariş onayındaki eşleştirme kullanılır ve aynı barkoddan önce gelir", async () => {
  const { client } = fakeClient([listing("8690000000001"), listing("555")])
  const db = fakeDb({
    ...PRODUCTS,
    "online_product_links/tgo_8690000000001": { productId: "p2" },
    "online_product_links/ys_555": { productId: "p1" },
  })
  const states = await new OnlineListings(db, "trendyol", client, 0).status(["p1", "p2"])
  assert.equal(states.p1.status, "unmatched")
  assert.deepEqual(states.p2.status === "matched" && states.p2.titles, ["İlan 8690000000001"])
})

test("elle eşleştirme hatırlanır, 'satılmıyor' seçilebilir ve geri alınabilir", async () => {
  const { client } = fakeClient([listing("777")])
  const db = fakeDb(PRODUCTS)
  const service = new OnlineListings(db, "trendyol", client, 0)
  assert.equal((await service.link("p2", "777", "u1")).status, "matched")
  assert.equal((await service.status(["p2"])).p2.status, "matched")
  assert.equal((await service.link("p2", null, "u1")).status, "notSold")
  assert.equal((await service.link("p2", undefined, "u1")).status, "unmatched")
  await assert.rejects(service.link("p2", "yok", "u1"), /bulunamadı/)
})

test("kapatma yalnızca seçilen ürünün ilanına gider", async () => {
  const listings = [listing("8690000000001"), listing("999")]
  const { client, calls } = fakeClient(listings)
  const [result] = await new OnlineListings(fakeDb(PRODUCTS), "trendyol", client, 0).change([change("p1", false)], "u1")
  assert.deepEqual([result.error, result.pending], [null, false])
  assert.deepEqual(calls, [{ keys: ["8690000000001"], onSale: false }])
  assert.equal(listings[1].onSale, true)
})

test("eşleşmeyen ve fiyatı olmayan ürün için platforma istek gitmez", async () => {
  const { client, calls } = fakeClient([listing("8690000000001", { price: 0, onSale: false })])
  const service = new OnlineListings(fakeDb(PRODUCTS), "trendyol", client, 0)
  const results = await service.change([change("p1", true), change("p2", false)], "u1")
  assert.equal(results.find((item) => item.productId === "p1")!.error, "fiyatı yok")
  assert.match(results.find((item) => item.productId === "p2")!.error!, /eşleştirin/)
  assert.equal(calls.length, 0)
  const { p1 } = await service.status(["p1"])
  assert.equal(p1.status === "matched" && p1.blocked, "fiyatı yok")
})

test("platformun reddettiği değişiklik hata döner ve yapılmış gibi kaydedilmez", async () => {
  const { client } = fakeClient([listing("8690000000001")], { errors: { "8690000000001": "Reddedildi" } })
  const service = new OnlineListings(fakeDb(PRODUCTS), "trendyol", client, 0)
  assert.equal((await service.change([change("p1", false)], "u1"))[0].error, "Reddedildi")
  const { p1 } = await service.status(["p1"])
  assert.deepEqual(p1.status === "matched" && [p1.onSale, p1.pending], [true, false])
})

test("henüz uygulanmayan değişiklik beklemede görünür, uzun sürerse gerçek durum gösterilir", async () => {
  const { client } = fakeClient([listing("8690000000001")], { applies: false })
  const db = fakeDb(PRODUCTS)
  const service = new OnlineListings(db, "trendyol", client, 0)
  assert.equal((await service.change([change("p1", false)], "u1"))[0].pending, true)
  let { p1 } = await service.status(["p1"])
  assert.deepEqual(p1.status === "matched" && [p1.onSale, p1.pending], [false, true])
  db.store.get("online_listing_changes/tgo_8690000000001").at -= 60 * 60_000
  p1 = (await service.status(["p1"])).p1
  assert.deepEqual(p1.status === "matched" && [p1.onSale, p1.pending], [true, false])
})

test("stok girişinde yalnızca açılabilecek kapalı ilan sorulur", () => {
  const matched = { status: "matched" as const, onSale: false, titles: [], pending: false, blocked: null }
  assert.equal(canBeReopened({ trendyol: matched }), true)
  assert.equal(canBeReopened({ trendyol: { ...matched, onSale: true }, yemeksepeti: { status: "unmatched" } }), false)
  assert.equal(canBeReopened({ trendyol: { ...matched, blocked: "fiyatı yok" } }), false)
})

const json = (body: any, status = 200) => new Response(JSON.stringify(body), { status })

function tgoServer(failure?: { path: string; reason: string }) {
  const sent: Array<{ method: string; path: string; items: any[] }> = []
  let last: { path: string; items: any[] } | null = null
  const fetchFn = (async (url: string, init: any = {}) => {
    const path = new URL(url).pathname
    if (path.endsWith("/store-listing")) return json({ groceries: [{ id: 42 }] })
    if (path.includes("/batch-requests/")) {
      const failed = failure && last!.path.endsWith(failure.path)
      return json({ status: "COMPLETED", items: last!.items.map((item) => ({ requestItem: { barcode: item.barcode }, status: failed ? "FAILED" : "SUCCESS", failureReasons: failed ? [failure.reason] : [] })) })
    }
    last = { path, items: JSON.parse(init.body).items }
    sent.push({ method: init.method, path: path.split("/").pop()!, items: last.items })
    return json({ batchRequestId: "b1" })
  }) as any
  const client = createTgoListingClient({ supplierId: "1", apiKey: "k", apiSecret: "s", executorEmail: "e", baseUrl: "https://t.test" }, fetchFn, 0)
  return { client, sent }
}

test("Trendyol: kapatma sebebiyle ve yalnızca bu şube için gönderilir", async () => {
  const { client, sent } = tgoServer()
  const result = await client.setOnSale([listing("1")], false)
  assert.deepEqual(sent, [{ method: "PUT", path: "sale-off", items: [{ barcode: "1", storeId: 42, saleOffReason: "SELLER_CLOSED" }] }])
  assert.deepEqual(result.get("1"), { error: null, pending: false })
})

test("Trendyol: açarken yalnızca stoğu 0 olana önce stok gönderilir", async () => {
  const { client, sent } = tgoServer()
  await client.setOnSale([listing("1", { quantity: 0 }), listing("2")], true)
  assert.deepEqual(sent.map((call) => [call.path, call.items.map((item) => item.barcode)]), [["price-and-inventory", ["1"]], ["sale-on", ["1", "2"]]])
  assert.equal(sent[0].items[0].sellingPrice, undefined)
})

test("Trendyol: stoğu reddedilen ürün açılmaya çalışılmaz, nedeni döner", async () => {
  const { client, sent } = tgoServer({ path: "price-and-inventory", reason: "Gün sonuna kadar güncellenemez" })
  const result = await client.setOnSale([listing("1", { quantity: 0 })], true)
  assert.equal(result.get("1")!.error, "Gün sonuna kadar güncellenemez")
  assert.deepEqual(sent.map((call) => call.path), ["price-and-inventory"])
})

test("Yemeksepeti: yalnızca satış durumu gönderilir, fiyata dokunulmaz; katalog bütün sayfalarıyla okunur", async () => {
  const sent: any[] = []
  const fetchFn = (async (url: string, init: any = {}) => {
    if (url.endsWith("/oauth/token")) return json({ access_token: "t", expires_in: 7200 })
    if (init.method === "PUT") {
      sent.push(JSON.parse(init.body))
      return json({ job_id: "j" }, 202)
    }
    const page = new URL(url).searchParams.get("page")
    return json({ total_pages: 2, products: [{ sku: `S${page}`, barcodes: ["1"], title: { tr_TR: "Mama" }, price: "30.100", active: page === "1" }] })
  }) as any
  const client = createYemeksepetiListingClient({ clientId: "c", clientSecret: "s", chainId: "ch", vendorId: "v", baseUrl: "https://y.test" }, fetchFn)
  const listings = await client.list()
  assert.deepEqual(listings.map((item) => [item.key, item.title, item.price, item.onSale]), [["S1", "Mama", 30.1, true], ["S2", "Mama", 30.1, false]])
  await client.setOnSale([listings[0]], false)
  assert.deepEqual(sent, [{ products: [{ sku: "S1", active: false }] }])
})
