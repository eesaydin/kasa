import test from "node:test"
import assert from "node:assert/strict"
import { FieldValue, Timestamp } from "firebase-admin/firestore"
import { initialAmounts, parseDecimal, updateAmounts } from "../lib/online-orders/amounts.ts"
import { hasNewPendingOrder } from "../lib/online-orders/core.ts"
import { normalizeTgoPackage } from "../lib/online-orders/trendyol.ts"
import { normalizeYemeksepetiOrder } from "../lib/online-orders/yemeksepeti.ts"
import { fetchTgoPackages, getTgoConfig } from "../lib/server/tgo-client.ts"
import { applyOrderAction, listOpenOrders, receiveOrder, storeDayId, syncOrders, takeCancellations } from "../lib/server/online-orders.ts"
import { fetchYemeksepetiOrders, getYemeksepetiConfig, isAuthenticWebhook, isForVendor } from "../lib/server/yemeksepeti-client.ts"

// Firestore'un burada kullanılan kısmını bellekte taklit eder; gerçek veritabanına bağlanmaz.
class FakeFirestore {
  docs = new Map<string, any>()
  auto = 0

  doc(path: string): any {
    return {
      path,
      id: path.split("/").pop(),
      get: async () => this.snap(path),
      set: async (data: any, options?: any) => this.write(path, data, options?.merge ? "merge" : "set"),
      update: async (data: any) => this.write(path, data, "update"),
    }
  }

  snap(path: string) {
    const data = this.docs.get(path)
    return { exists: data !== undefined, id: path.split("/").pop(), ref: this.doc(path), data: () => data }
  }

  collection(name: string): any {
    const build = (filters: Array<(data: any) => boolean>, order?: string, max = Infinity): any => ({
      doc: (id: string) => this.doc(`${name}/${id}`),
      where: (field: string, op: string, value: any) =>
        build([...filters, (data) => (op === "==" ? data[field] === value : op === "in" ? value.includes(data[field]) : typeof data[field] === "string" && data[field] > value)], order, max),
      orderBy: (field: string) => build(filters, field, max),
      limit: (count: number) => build(filters, order, count),
      count: () => ({ get: async () => ({ data: () => ({ count: this.run(name, filters).length }) }) }),
      get: async () => {
        const docs = this.run(name, filters)
        if (order) docs.sort((a, b) => b.data()[order].toMillis() - a.data()[order].toMillis())
        return { docs: docs.slice(0, max) }
      },
    })
    return build([])
  }

  run(name: string, filters: Array<(data: any) => boolean>) {
    return Array.from(this.docs.keys())
      .filter((path) => path.startsWith(`${name}/`) && filters.every((filter) => filter(this.docs.get(path))))
      .map((path) => this.snap(path))
  }

  async runTransaction(fn: any) {
    const writes: Array<() => void> = []
    const read = (target: any) => {
      assert.equal(writes.length, 0, "Firestore işlemlerinde okumalar yazmalardan önce olmalı")
      return target.get()
    }
    const result = await fn({
      get: read,
      set: (ref: any, data: any, options?: any) => writes.push(() => this.write(ref.path, data, options?.merge ? "merge" : "set")),
      update: (ref: any, data: any) => writes.push(() => this.write(ref.path, data, "update")),
    })
    writes.forEach((write) => write())
    return result
  }

  write(path: string, data: any, mode: "set" | "merge" | "update") {
    if (mode === "update") assert.ok(this.docs.has(path), `Belge yok: ${path}`)
    const target = mode === "set" ? {} : structuredCloneDoc(this.docs.get(path) || {})
    for (const [key, value] of Object.entries(data)) {
      assert.notEqual(value, undefined, `Firestore undefined kabul etmez: ${path} ${key}`)
      const keys = mode === "update" ? key.split(".") : [key]
      let parent = target
      keys.slice(0, -1).forEach((part) => (parent = parent[part] ??= {}))
      const last = keys[keys.length - 1]
      parent[last] = resolveValue(value, parent[last])
    }
    this.docs.set(path, target)
  }
}

function structuredCloneDoc(value: any): any {
  if (Array.isArray(value)) return value.map(structuredCloneDoc)
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, structuredCloneDoc(item)]))
  }
  return value
}

function resolveValue(value: any, current: any) {
  if (!(value instanceof FieldValue)) return structuredCloneDoc(value)
  if (value.isEqual(FieldValue.serverTimestamp())) return Timestamp.now()
  const transform = value as any
  if (typeof transform.operand === "number") return (current || 0) + transform.operand
  if (Array.isArray(transform.elements)) return Array.from(new Set([...(current || []), ...transform.elements]))
  throw new Error("Desteklenmeyen FieldValue")
}

const T0 = new Date("2026-12-27T10:00:00Z")
const later = (minutes: number) => new Date(T0.getTime() + minutes * 60_000)

const pkg = (id: string, overrides: any = {}) => ({
  id,
  orderNumber: `N${id}`,
  packageStatus: "Created",
  orderDate: later(1).getTime(),
  lines: [{ barcode: "111", product: { name: "Kedi Maması" }, items: [{ price: 100 }, { price: 100 }] }],
  ...overrides,
})

const syncTgoOrders = (db: any, fetchPackages: () => Promise<any[]>, now: Date) =>
  syncOrders(db, "trendyol", async () => (await fetchPackages()).map((raw) => normalizeTgoPackage(raw, now)), now)

async function setup(baseline: any[] = []) {
  const fake = new FakeFirestore()
  fake.docs.set("products/p1", { name: "Kedi Maması", barcode: "111", unit: "adet", stock: 10, averageCost: 40, isArchived: false })
  fake.docs.set("products/p2", { name: "Açık Mama", barcode: "222", unit: "kg", stock: 5, averageCost: 60, isArchived: false })
  const db = fake as any
  await syncTgoOrders(db, async () => baseline, T0)
  return { fake, db, sync: (packages: any[], minutes: number) => syncTgoOrders(db, async () => packages, later(minutes)) }
}

test("Kuponun satıcı payı ve iptal edilen kalemler tutardan düşülür", () => {
  const order = normalizeTgoPackage(
    pkg("1", {
      lines: [{
        barcode: "111",
        product: { name: "A" },
        items: [{ price: 50, coupons: [{ amount: { seller: 5 } }] }, { price: 50, isCancelled: true }],
      }],
    }),
    later(2)
  )!
  assert.equal(order.gross, 45)
  assert.equal(order.lines[0].itemCount, 1)
})

test("Üç saat ileri gelen sipariş saati gelecekte bırakılmaz", () => {
  const order = normalizeTgoPackage(pkg("1", { orderDate: later(180).getTime() }), later(5))!
  assert.equal(order.orderedAt.getTime(), later(5).getTime())
})

test("Mağaza günü sunucunun değil İstanbul'un saatine göre bulunur", () => {
  assert.equal(storeDayId(new Date("2026-12-27T22:30:00Z")), "2026-12-28")
})

/** Modalın yaptığı gibi, gösterilen eşleşmelerle onaylar */
async function approve(db: any, id: string, overrides: any = {}) {
  const order = (await listOpenOrders(db)).find((item) => item.id === id)!
  await applyOrderAction(db, id, {
    action: "approve",
    contentKey: order.contentKey,
    lines: order.matches.map((match) => ({ productId: match?.productId ?? "", quantity: match?.quantity ?? 0 })),
    net: Number((order.gross * 0.74).toFixed(2)),
    ...overrides,
  }, "u1")
}

test("İlk çalışmada mevcut siparişler onaya sunulmaz", async () => {
  const { db, sync } = await setup([pkg("1")])
  await sync([pkg("1", { packageStatus: "Delivered" }), pkg("9", { orderNumber: "N1" })], 2)
  assert.deepEqual(await listOpenOrders(db), [])
})

test("Barkodu tutan sipariş bile onaysız satışa yazılmaz", async () => {
  const { fake, db, sync } = await setup()
  await sync([pkg("1", { customer: { firstName: "Ayşe", lastName: "Yılmaz" } })], 2)
  const [order] = await listOpenOrders(db)
  assert.equal(order.customerName, "Ayşe Yılmaz")
  assert.deepEqual(order.matches, [{ productId: "p1", quantity: 2 }])
  assert.equal(fake.docs.has("sales/tgo_1"), false)
  assert.equal(fake.docs.get("products/p1").stock, 10)
})

test("Onaylanan sipariş bir kez satışa yazılır; stok, net tutar ve günlük özet güncellenir", async () => {
  const { fake, db, sync } = await setup()
  await sync([pkg("1")], 2)
  await approve(db, "tgo_1")
  await sync([pkg("1", { packageStatus: "Delivered" })], 4)
  assert.deepEqual(await listOpenOrders(db), [])

  const sale = fake.docs.get("sales/tgo_1")
  assert.equal(sale.totalAmount, 148)
  assert.equal(sale.commissionRate, 0.26)
  assert.equal(sale.channel, "trendyol")
  assert.equal(sale.onlineOrderNumber, "N1")
  assert.equal(sale.items[0].unitPrice, 74)
  assert.equal(fake.docs.get("products/p1").stock, 8)
  assert.equal(fake.docs.get("daily_stats/2026-12-27").salesTrendyol, 148)
  assert.equal(fake.docs.get("daily_stats/2026-12-27").onlineTransactionCount, 1)
  assert.equal(fake.docs.get("daily_product_stats/2026-12-27_p1").quantitySold, 2)
  assert.equal(fake.docs.get("products/p1").reorderStats.days.d20261227.q, 2)
})

test("Değiştirilen komisyonla girilen net tutar kuruşu kuruşuna kaydedilir", async () => {
  const { fake, db, sync } = await setup()
  await sync([pkg("1", { lines: [
    { barcode: "111", product: { name: "A" }, items: [{ price: 33.33 }] },
    { barcode: "222", product: { name: "B", weight: {}, saleUnitValue: "500", saleUnitType: "Gr" }, items: [{ price: 66.67 }] },
  ] })], 2)
  await approve(db, "tgo_1", { net: 81.01 })
  const sale = fake.docs.get("sales/tgo_1")
  assert.equal(sale.totalAmount, 81.01)
  assert.equal(Number(sale.items.reduce((sum: number, item: any) => sum + item.subtotal, 0).toFixed(2)), 81.01)
  assert.equal(fake.docs.get("daily_stats/2026-12-27").salesTrendyol, 81.01)
  assert.equal(fake.docs.get("products/p2").stock, 4.5)
})

test("Net tutar platform tutarını aşamaz", async () => {
  const { fake, db, sync } = await setup()
  await sync([pkg("1")], 2)
  await assert.rejects(approve(db, "tgo_1", { net: 201 }), /büyük olamaz/)
  assert.equal(fake.docs.has("sales/tgo_1"), false)
})

test("Kullanıcı bakarken içeriği değişen sipariş eski haliyle onaylanamaz", async () => {
  const { db, sync } = await setup()
  await sync([pkg("1")], 2)
  const [{ contentKey }] = await listOpenOrders(db)
  await sync([pkg("1", { lines: [{ barcode: "111", product: { name: "Kedi Maması" }, items: [{ price: 100 }] }] })], 4)
  await assert.rejects(approve(db, "tgo_1", { contentKey }), /değişti/)
  await approve(db, "tgo_1")
})

test("Aynı sipariş iki ekrandan iki kez onaylanamaz", async () => {
  const { fake, db, sync } = await setup()
  await sync([pkg("1")], 2)
  const [{ contentKey }] = await listOpenOrders(db)
  const input = { action: "approve" as const, contentKey, net: 148, lines: [{ productId: "p1", quantity: 2 }] }
  await applyOrderAction(db, "tgo_1", input, "u1")
  await assert.rejects(applyOrderAction(db, "tgo_1", input, "u2"), /onay beklemiyor/)
  assert.equal(fake.docs.get("products/p1").stock, 8)
})

test("Aynı anda gelen ikinci eşitleme atlanır", async () => {
  const { sync } = await setup()
  await sync([pkg("1")], 2)
  assert.equal((await sync([pkg("2")], 2)).skipped, true)
})

test("Onaylanmadan iptal olan sipariş bekleyenlerden düşer", async () => {
  const { fake, db, sync } = await setup()
  await sync([pkg("1")], 2)
  assert.equal((await sync([pkg("1", { packageStatus: "Cancelled", lines: [] })], 4)).cancelled, 1)
  assert.deepEqual(await listOpenOrders(db), [])
  assert.equal(fake.docs.get("products/p1").stock, 10)
})

test("İptal, satışı bir kez iade eder ve stoğu geri koyar", async () => {
  const { fake, db, sync } = await setup()
  await sync([pkg("1")], 2)
  await approve(db, "tgo_1")
  assert.equal((await sync([pkg("1", { packageStatus: "Cancelled", lines: [] })], 4)).cancelled, 1)
  assert.equal((await sync([pkg("1", { packageStatus: "UnSupplied", lines: [] })], 6)).cancelled, 0)

  assert.equal(fake.docs.get("products/p1").stock, 10)
  assert.equal(fake.docs.get("sales/tgo_1").refunded, true)
  assert.equal(fake.docs.get("refunds/tgo_1").totalAmount, 148)
  assert.equal(fake.docs.get("daily_stats/2026-12-27").totalRefunds, 148)
  assert.equal(fake.docs.get("daily_product_stats/2026-12-27_p1").quantitySold, 0)
})

test("Panelde elle iade edilmiş satış, iptalde ikinci kez iade edilmez", async () => {
  const { fake, db, sync } = await setup()
  await sync([pkg("1")], 2)
  await approve(db, "tgo_1")
  fake.docs.get("sales/tgo_1").refunded = true
  await sync([pkg("1", { packageStatus: "Cancelled" })], 4)
  assert.equal(fake.docs.has("refunds/tgo_1"), false)
  assert.equal(fake.docs.get("products/p1").stock, 8)
})

test("Bölünen pakette eski satış geri alınır, kalan ürünler onaya gelir", async () => {
  const { fake, db, sync } = await setup()
  fake.docs.get("products/p1").stock = 2
  await sync([pkg("1")], 2)
  await approve(db, "tgo_1")
  const rest = pkg("2", { orderNumber: "N1", lines: [{ barcode: "111", product: { name: "Kedi Maması" }, items: [{ price: 100 }] }] })
  assert.equal((await sync([rest, pkg("1", { packageStatus: "UnPacked" })], 4)).cancelled, 1)
  assert.equal(fake.docs.get("products/p1").stock, 2)
  await approve(db, "tgo_2")
  assert.equal(fake.docs.get("products/p1").stock, 1)
})

test("Stok yetmezse satış yazılmaz, stok düzelince onaylanabilir", async () => {
  const { fake, db, sync } = await setup()
  fake.docs.get("products/p1").stock = 1
  await sync([pkg("1")], 2)
  await assert.rejects(approve(db, "tgo_1"), /Yetersiz stok/)
  assert.equal(fake.docs.has("sales/tgo_1"), false)
  assert.equal(fake.docs.get("products/p1").stock, 1)

  fake.docs.get("products/p1").stock = 5
  await approve(db, "tgo_1")
  assert.equal(fake.docs.get("products/p1").stock, 3)
})

test("Elle seçilen eşleşme hatırlanır ve sonraki onayda düzeltilebilir", async () => {
  const { fake, db, sync } = await setup()
  const unknown = (id: string) => pkg(id, { lines: [{ barcode: "999", product: { name: "3'lü Paket" }, items: [{ price: 100 }] }] })
  await sync([unknown("1")], 2)
  assert.deepEqual((await listOpenOrders(db))[0].matches, [null])
  await approve(db, "tgo_1", { lines: [{ productId: "p1", quantity: 3 }] })
  assert.equal(fake.docs.get("products/p1").stock, 7)

  await sync([unknown("1"), unknown("2")], 4)
  assert.deepEqual((await listOpenOrders(db))[0].matches, [{ productId: "p1", quantity: 3 }])
  await approve(db, "tgo_2", { lines: [{ productId: "p2", quantity: 1 }] })
  await sync([unknown("1"), unknown("2"), unknown("3")], 6)
  assert.deepEqual((await listOpenOrders(db))[0].matches, [{ productId: "p2", quantity: 1 }])
})

test("Aynı barkodda iki ürün varsa seçim kullanıcıya bırakılır", async () => {
  const { fake, db, sync } = await setup()
  fake.docs.set("products/p3", { name: "Kedi Maması 2", barcode: "111", unit: "adet", stock: 5, isArchived: false })
  await sync([pkg("1")], 2)
  assert.deepEqual((await listOpenOrders(db))[0].matches, [null])
})

test("Atlanan sipariş, bölünse bile bir daha sorulmaz", async () => {
  const { db, sync } = await setup()
  await sync([pkg("1")], 2)
  await applyOrderAction(db, "tgo_1", { action: "dismiss" }, "u1")
  await sync([pkg("2", { orderNumber: "N1" })], 4)
  assert.deepEqual(await listOpenOrders(db), [])
})

test("Müşteri iadesi satışı değiştirmez, kontrol için bildirilir", async () => {
  const { fake, db, sync } = await setup()
  await sync([pkg("1")], 2)
  await approve(db, "tgo_1")
  await sync([pkg("1", { packageStatus: "Returned" })], 4)
  assert.equal(fake.docs.get("products/p1").stock, 8)
  assert.match((await listOpenOrders(db))[0].notice!, /iade/)
  await applyOrderAction(db, "tgo_1", { action: "acknowledge" }, "u1")
  assert.deepEqual(await listOpenOrders(db), [])
})

test("Bağlantı hatası kaydedilir ve sonraki eşitleme kaldığı yerden sürer", async () => {
  const { fake, db, sync } = await setup()
  await assert.rejects(syncTgoOrders(db, async () => { throw new Error("koptu") }, later(2)))
  assert.equal(fake.docs.get("integration_state/tgo").lastError, "koptu")
  await sync([pkg("1")], 4)
  assert.equal((await listOpenOrders(db)).length, 1)
  assert.equal(fake.docs.get("integration_state/tgo").lastError, null)
})

test("Komisyon oranı, kesinti ve net tutar birbirini günceller", () => {
  const start = initialAmounts(1550, 0.26)
  assert.deepEqual(start, { rate: "26", commission: "403,00", net: "1147,00" })
  assert.deepEqual(updateAmounts(start, 1550, "commission", "310"), { rate: "20", commission: "310", net: "1240,00" })
  assert.deepEqual(updateAmounts(start, 1550, "net", "1.240,00"), { rate: "20", commission: "310,00", net: "1.240,00" })
  assert.deepEqual(updateAmounts(start, 1550, "rate", "22,5"), { rate: "22,5", commission: "348,75", net: "1201,25" })
  assert.equal(updateAmounts(start, 1550, "commission", "1600").net, "")
  assert.ok(Number.isNaN(parseDecimal("12a")))
})

test("API isteği belgelenen adres ve başlıklarla, tüm sayfalar için yapılır", async () => {
  const env = { TGO_SUPPLIER_ID: "42", TGO_API_KEY: "k", TGO_API_SECRET: "s", TGO_EXECUTOR_EMAIL: "a@example.com" }
  assert.equal(getTgoConfig({ ...env, TGO_API_SECRET: "" }), null)
  const calls: Array<{ url: URL; headers: any }> = []
  const fakeFetch = async (url: any, init: any) => {
    calls.push({ url: new URL(url), headers: init.headers })
    const page = Number(new URL(url).searchParams.get("page"))
    return Response.json({ totalPages: 2, content: [{ id: `p${page}` }] })
  }
  const packages = await fetchTgoPackages(getTgoConfig(env)!, T0, fakeFetch as any)
  assert.equal(packages.length, 2)
  assert.equal(calls.length, 4)
  assert.equal(calls[0].url.pathname, "/integrator/order/grocery/suppliers/42/packages")
  assert.equal(calls[0].headers["User-Agent"], "42 - SelfIntegration")
  assert.equal(calls[0].headers.Authorization, `Basic ${btoa("k:s")}`)
  assert.deepEqual(calls[2].url.searchParams.getAll("status"), ["Cancelled", "UnSupplied", "UnPacked"])
  await assert.rejects(fetchTgoPackages(getTgoConfig(env)!, T0, (async () => new Response("", { status: 401 })) as any), /kabul edilmedi/)
})

// --- Yemeksepeti ---

const unit = (barcode: string, quantity: number, total: number, overrides: any = {}) => ({
  sku: `sku-${barcode}`, barcode: [barcode], name: "Kedi Maması", status: "IN_CART",
  pricing: { pricing_type: "UNIT", quantity, unit_price: total / (quantity || 1), total_price: total }, ...overrides,
})
const ysOrder = (overrides: any = {}) => ({
  order_id: "85649d5b-fc07-4c96-8ddb-91e03525ae35", external_order_id: "lt8g-2543-em09", order_code: "5724",
  client: { store_id: "lt8g", external_partner_config_id: "254900" },
  customer: { first_name: "***", last_name: "***" },
  items: [unit("0000000000111", 2, 200)],
  payment: { sub_total: 200, order_total: 200, discount: 0 },
  cancellation: { reason: "", cancelled_by: "" },
  status: "READY_FOR_PICKUP", sys: { created_at: "2026-12-27T10:01:00.000Z" }, ...overrides,
})
const YS_ID = "ys_85649d5b-fc07-4c96-8ddb-91e03525ae35"
const ys = (overrides?: any) => normalizeYemeksepetiOrder(ysOrder(overrides), later(5))!

async function setupYs() {
  const { fake, db } = await setup()
  fake.docs.get("products/p1").barcode = "8690000000111"
  return { fake, db, items: [unit("08690000000111", 2, 200)] }
}

test("Yemeksepeti: toplanan miktar esas alınır, bulunamayan ve değiştirilen ürün satıra girmez", () => {
  const order = ys({
    items: [
      unit("04710784965544", 2, 178, { original_pricing: { quantity: 3, total_price: 267 } }),
      unit("1", 0, 0, { status: "NOT_FOUND" }),
      unit("2", 1, 50, { status: "REPLACED" }),
      { sku: "K1", barcode: [], name: "Açık Mama", status: "IN_CART", pricing: { pricing_type: "KG", quantity: 1, weight: 0.75, total_price: 90 } },
    ],
    payment: { sub_total: 268, order_total: 218, discount: -50 },
  })
  assert.deepEqual(order.lines.map(({ barcode, itemCount, weightKg, gross }) => [barcode, itemCount, weightKg, gross]), [
    ["4710784965544", 2, null, 178], ["K1", 1, 0.75, 90],
  ])
  assert.equal(order.gross, 268)
  assert.equal(order.customerPaid, 218)
  assert.equal(order.customerName, null)
  assert.equal(order.orderNumber, "lt8g-2543-em09")
  assert.equal(order.orderedAt.toISOString(), "2026-12-27T10:01:00.000Z")
})

test("Yemeksepeti: satıra yansımayan ürün indirimi kuruşu kuruşuna dağıtılır", () => {
  const order = ys({ items: [unit("1", 1, 100), unit("2", 1, 100), unit("3", 1, 100)], payment: { sub_total: 250 } })
  assert.equal(order.gross, 250)
  assert.equal(order.customerPaid, null)
})

test("Yemeksepeti: hazırlanmamış, bilinmeyen veya bozuk sipariş alınmaz", () => {
  assert.equal(ys({ status: "RECEIVED" }), null)
  assert.equal(ys({ status: "YENI_DURUM" }), null)
  assert.equal(ys({ order_id: "../sales/x" }), null)
  assert.equal(normalizeYemeksepetiOrder(null), null)
  assert.equal(ys({ status: "CANCELED" }).phase, "reversed")
  assert.equal(ys({ status: "picked_up" }).phase, "active")
})

test("Yemeksepeti: tekrarlanan bildirim tek satış olur, iptal stoğu geri koyar", async () => {
  const { fake, db, items } = await setupYs()
  await receiveOrder(db, ys({ items }))
  await receiveOrder(db, ys({ items }))
  const open = await listOpenOrders(db)
  assert.equal(open.length, 1)
  assert.equal(open[0].platform, "yemeksepeti")
  assert.deepEqual(open[0].matches, [{ productId: "p1", quantity: 2 }])
  assert.equal(fake.docs.get("products/p1").stock, 10)

  await approve(db, YS_ID, { net: 156 })
  const sale = fake.docs.get(`sales/${YS_ID}`)
  assert.equal(sale.channel, "yemeksepeti")
  assert.equal(sale.totalAmount, 156)
  assert.equal(sale.commissionRate, 0.22)
  assert.equal(fake.docs.get("daily_stats/2026-12-27").salesYemeksepeti, 156)
  assert.equal(fake.docs.get("products/p1").stock, 8)

  await receiveOrder(db, ys({ items, status: "DELIVERED" }))
  assert.deepEqual(await listOpenOrders(db), [])

  const cancelled = ys({ items: [], status: "CANCELLED" })
  await receiveOrder(db, cancelled)
  await receiveOrder(db, cancelled)
  assert.equal(fake.docs.get("products/p1").stock, 10)
  assert.equal(fake.docs.get(`refunds/${YS_ID}`).totalAmount, 156)
  assert.match(fake.docs.get(`refunds/${YS_ID}`).reason, /Yemeksepeti/)
  assert.equal(await takeCancellations(db, "yemeksepeti"), 1)
  assert.equal(await takeCancellations(db, "yemeksepeti"), 0)
})

test("Yemeksepeti: iptalden sonra gelen gecikmiş bildirim siparişi geri getirmez", async () => {
  const { db, items } = await setupYs()
  await receiveOrder(db, ys({ items, status: "CANCELLED" }))
  await receiveOrder(db, ys({ items }))
  assert.deepEqual(await listOpenOrders(db), [])
})

test("Yemeksepeti: kurye aldıktan sonraki iptal stoğa dokunmaz, karar kullanıcıya kalır", async () => {
  const { fake, db, items } = await setupYs()
  const pickedUpCancel = ys({ items: [], status: "CANCELLED", cancellation: { post_picked_up: true } })
  await receiveOrder(db, ys({ items }))
  await receiveOrder(db, pickedUpCancel)
  const [order, ...rest] = await listOpenOrders(db)
  assert.equal(rest.length, 0)
  assert.equal(order.state, "pending")
  assert.equal(order.lines.length, 1)
  assert.match(order.notice!, /teslimatta iptal/)

  await approve(db, YS_ID)
  assert.deepEqual(await listOpenOrders(db), [])
  await receiveOrder(db, pickedUpCancel)
  assert.deepEqual(await listOpenOrders(db), [])
  assert.equal(fake.docs.get("products/p1").stock, 8)
})

test("Yemeksepeti: atlanan sipariş geri gelmez; eşitleme bildirimle geleni ikilemez", async () => {
  const { db, items } = await setupYs()
  const sync = (orders: any[], minutes: number) => syncOrders(db, "yemeksepeti", async () => orders, later(minutes))
  await sync([ys({ items, order_id: "eski", external_order_id: "eski" })], 0)
  await receiveOrder(db, ys({ items, order_id: "eski", external_order_id: "eski", status: "DELIVERED" }))
  assert.deepEqual(await listOpenOrders(db), [])

  await receiveOrder(db, ys({ items }))
  await sync([ys({ items }), ys({ items, order_id: "kacan", external_order_id: "kacan" })], 2)
  assert.equal((await listOpenOrders(db)).length, 2)
  await applyOrderAction(db, YS_ID, { action: "dismiss" }, "u1")
  await receiveOrder(db, ys({ items, status: "DELIVERED" }))
  assert.deepEqual((await listOpenOrders(db)).map((order) => order.id), ["ys_kacan"])
})

test("Yemeksepeti: imza, dokümandaki resmî örnekle doğrulanır", () => {
  const secret = "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY"
  const body = Buffer.from('{"order_id":"123","status":"READY"}')
  const signature = "304ffd0a5dc5027c601585f417ce8722c5b6d0bc4ecd071e5cc6191128fb76d3"
  const check = (headers: Record<string, string>, raw = body) => isAuthenticWebhook(secret, raw, new Headers(headers))
  assert.equal(check({ "X-DH-Signature": signature }), true)
  assert.equal(check({ "X-DH-Signature": signature }, Buffer.from('{"order_id":"124","status":"READY"}')), false)
  assert.equal(check({ "X-DH-Signature": signature.toUpperCase() }), false)
  assert.equal(check({ "X-DH-Signature": `${signature}, ${signature}` }), false)
  // Hatalı imza, doğru sabit anahtarla bile geçmez.
  assert.equal(check({ "X-DH-Signature": "0".repeat(64), Authorization: secret }), false)
  assert.equal(check({ Authorization: secret }), true)
  assert.equal(check({ Authorization: "yanlis" }), false)
  assert.equal(check({}), false)
})

test("Yemeksepeti: anahtar bir kez alınır, tüm sayfalar belgelenen adresten çekilir", async () => {
  const env = { YEMEKSEPETI_CLIENT_ID: "c", YEMEKSEPETI_CLIENT_SECRET: "s", YEMEKSEPETI_CHAIN_ID: "zincir", YEMEKSEPETI_VENDOR_ID: "lt8g" }
  assert.equal(getYemeksepetiConfig({}), null)
  assert.equal(getYemeksepetiConfig({ YEMEKSEPETI_WEBHOOK_SECRET: "x" })!.api, null)
  const config = getYemeksepetiConfig(env)!
  assert.ok(isForVendor(ysOrder(), "lt8g") && isForVendor(ysOrder(), "254900") && !isForVendor(ysOrder(), "baska"))

  const calls: Array<{ url: URL; init: any }> = []
  const fakeFetch = (async (input: any, init: any) => {
    const url = new URL(input)
    calls.push({ url, init })
    if (url.pathname === "/v2/oauth/token") return Response.json({ access_token: "jeton", expires_in: 7200 })
    return Response.json({ total_pages: 2, orders: [{ order_id: url.searchParams.get("page") }] })
  }) as any
  const orders = await fetchYemeksepetiOrders(config.api!, new Date(0), T0, fakeFetch)
  assert.deepEqual(orders.map((order) => order.order_id), ["1", "2"])
  assert.equal(calls.length, 3)
  assert.equal(calls[0].init.body.get("grant_type"), "client_credentials")
  assert.equal(calls[1].url.pathname, "/v2/chains/zincir/vendors/lt8g/orders")
  assert.equal(calls[1].init.headers.Authorization, "Bearer jeton")
  assert.equal(calls[1].url.searchParams.get("start_time"), "2026-10-29T10:00:00")
  assert.equal(calls[1].url.searchParams.get("end_time"), "2026-12-27T10:00:00")

  const refuse = (async () => new Response("", { status: 401 })) as any
  await assert.rejects(fetchYemeksepetiOrders(config.api!, T0, T0, refuse), /kabul edilmedi/)
  await assert.rejects(fetchYemeksepetiOrders(config.api!, T0, T0, (async () => Response.json({ access_token: "j", expires_in: 7200 })) as any), /alınamadı/)
})

test("ses yalnızca yeni gelen, onay bekleyen siparişte çalar", () => {
  const order = { id: "tgo_1", state: "pending" as const }
  assert.equal(hasNewPendingOrder(null, [order]), false)
  assert.equal(hasNewPendingOrder(new Set(), [order]), true)
  assert.equal(hasNewPendingOrder(new Set(["tgo_1"]), [order]), false)
  assert.equal(hasNewPendingOrder(new Set(), [{ id: "tgo_1", state: "recorded" }]), false)
})
