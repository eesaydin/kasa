import assert from "node:assert/strict";
import test from "node:test";
import {
  aggregateReorderChanges,
  calculateReorderSuggestions,
  getLocalDayKey,
  type ReorderSettings,
} from "../lib/reorder/core.ts";
import type { Product, SupplierCatalog } from "../types/index.ts";

const now = new Date(2026, 6, 14, 12);
const settings: ReorderSettings = {
  demandMode: "smart",
  targetDays: 30,
  riskFilter: "all",
  includeNoDemand: false,
  includeOtherLastSupplier: true,
};

function days(quantityPerDay: number, count: number, transactionsPerDay = 1) {
  return Object.fromEntries(Array.from({ length: count }, (_, offset) => {
    const date = new Date(now);
    date.setDate(date.getDate() - offset);
    return [getLocalDayKey(date), { q: quantityPerDay, tx: transactionsPerDay }];
  }));
}

function product(overrides: Partial<Product> = {}): Product {
  return {
    id: "p1", name: "Test Ürün", barcode: null, category: "Mama", unit: "adet", weight: null,
    stock: 0, minStockLevel: 0, averageCost: 10, salePrice: 20, imageUrl: null,
    parentProductId: null, isArchived: false, createdAt: now, updatedAt: now, createdBy: "u1",
    reorderStats: { schemaVersion: 1, days: days(1, 90) },
    lastPurchaseSupplierId: "s1",
    ...overrides,
  };
}

function catalog(products: Product[], overrides: Record<string, Partial<SupplierCatalog["products"][string]>> = {}): SupplierCatalog {
  return {
    supplierId: "s1",
    schemaVersion: 1,
    products: Object.fromEntries(products.map((item) => [item.id, {
      productId: item.id,
      productName: item.name,
      lastPurchaseId: "a1",
      lastPurchaseAt: new Date(2026, 6, 1),
      lastQuantity: 10,
      lastUnitCost: 9,
      purchaseCount: 2,
      ...overrides[item.id],
    }])),
  };
}

test("30/60/90 miktarları ve %55/%30/%15 akıllı hız hesaplanır", () => {
  const p = product({ reorderStats: { schemaVersion: 1, days: { ...days(3, 30), ...Object.fromEntries(Array.from({ length: 60 }, (_, index) => {
    const date = new Date(now); date.setDate(date.getDate() - index - 30);
    return [getLocalDayKey(date), { q: index < 30 ? 2 : 1, tx: 1 }];
  })) } } });
  const [result] = calculateReorderSuggestions({ products: [p], supplierId: "s1", catalog: catalog([p]), settings, now });
  assert.equal(result.q30, 90);
  assert.equal(result.q60, 150);
  assert.equal(result.q90, 180);
  assert.ok(Math.abs(result.dailyRate - (3 * 0.55 + 2.5 * 0.30 + 2 * 0.15)) < 0.0001);
});

test("stok tükenme tarihi dönem paydasını stokta kalınan güne indirir", () => {
  const p = product({ reorderStats: { schemaVersion: 1, days: days(1, 10), stockoutAt: new Date(2026, 6, 4) } });
  const [result] = calculateReorderSuggestions({ products: [p], supplierId: "s1", catalog: catalog([p]), settings: { ...settings, demandMode: "30" }, now });
  assert.ok(result.dailyRate > 0.45 && result.dailyRate < 0.55);
});

test("minimum stok yok sayılır; düşük/orta/yüksek güven katsayıları uygulanır", () => {
  const low = product({ id: "low", minStockLevel: 999, reorderStats: { schemaVersion: 1, days: { [getLocalDayKey(now)]: { q: 10, tx: 2 } } } });
  const medium = product({ id: "medium", reorderStats: { schemaVersion: 1, days: { [getLocalDayKey(now)]: { q: 12, tx: 4 } } } });
  const high = product({ id: "high", reorderStats: { schemaVersion: 1, days: { [getLocalDayKey(now)]: { q: 18, tx: 9 } } } });
  const result = calculateReorderSuggestions({ products: [low, medium, high], supplierId: "s1", catalog: catalog([low, medium, high]), settings: { ...settings, demandMode: "30" }, now });
  assert.equal(result.find((item) => item.productId === "low")?.suggestedQuantity, 5);
  assert.equal(result.find((item) => item.productId === "medium")?.confidenceFactor, 0.8);
  assert.equal(result.find((item) => item.productId === "high")?.confidenceFactor, 1);

  const covered = product({ id: "covered", stock: 40, minStockLevel: 999, reorderStats: { schemaVersion: 1, days: days(1, 30) } });
  assert.equal(calculateReorderSuggestions({ products: [covered], supplierId: "s1", catalog: catalog([covered]), settings: { ...settings, demandMode: "30" }, now }).length, 0);
});

test("iade, silme ve düzenleme farkları aynı günlük kovada netleştirilir", () => {
  const date = new Date(2026, 6, 10);
  const edit = aggregateReorderChanges([
    { date, quantityDelta: -5, transactionDelta: -1 },
    { date, quantityDelta: 3, transactionDelta: 1 },
  ]);
  assert.deepEqual(edit[getLocalDayKey(date)], { q: -2, tx: 0 });
  const fullRefund = aggregateReorderChanges([{ date, quantityDelta: -3, transactionDelta: -1 }]);
  const partialRefund = aggregateReorderChanges([{ date, quantityDelta: -1, transactionDelta: 0 }]);
  assert.equal(fullRefund[getLocalDayKey(date)].tx, -1);
  assert.equal(partialRefund[getLocalDayKey(date)].tx, 0);
});

test("90 günde talebi olmayan ürün varsayılan olarak dışlanır", () => {
  const p = product({ reorderStats: { schemaVersion: 1, days: {} }, minStockLevel: 10 });
  assert.equal(calculateReorderSuggestions({ products: [p], supplierId: "s1", catalog: catalog([p]), settings, now }).length, 0);
});

test("son alımı başka tedarikçiden olan ürün uyarı alır ve isteğe göre dışlanır", () => {
  const p = product({ lastPurchaseSupplierId: "s2" });
  const [result] = calculateReorderSuggestions({ products: [p], supplierId: "s1", catalog: catalog([p]), settings, now });
  assert.equal(result.isOtherLastSupplier, true);
  assert.equal(calculateReorderSuggestions({ products: [p], supplierId: "s1", catalog: catalog([p]), settings: { ...settings, includeOtherLastSupplier: false }, now }).length, 0);
});

test("alt ürün stoku ve talebi ağırlıkla ana ürüne çevrilir ve çift sayılmaz", () => {
  const parent = product({ id: "parent", weight: 10, stock: 1, reorderStats: { schemaVersion: 1, days: {} }, minStockLevel: 1 });
  const child = product({ id: "child", parentProductId: "parent", weight: 2, stock: 5, reorderStats: { schemaVersion: 1, days: days(1, 30) } });
  const [result] = calculateReorderSuggestions({ products: [parent, child], supplierId: "s1", catalog: catalog([parent]), settings: { ...settings, demandMode: "30" }, now });
  assert.equal(result.childrenIncluded, 1);
  assert.equal(result.effectiveStock, 2);
  assert.equal(result.q30, 6);
  const catalogWithChild = catalog([parent, child]);
  assert.equal(calculateReorderSuggestions({ products: [parent, child], supplierId: "s1", catalog: catalogWithChild, settings: { ...settings, demandMode: "30" }, now }).length, 1);
});

test("eski maliyet işaretlenir, sıfır tedarikçi maliyetinde ortalama maliyet kullanılır", () => {
  const p = product({ averageCost: 12 });
  const [result] = calculateReorderSuggestions({ products: [p], supplierId: "s1", catalog: catalog([p], { p1: { lastUnitCost: 0, lastPurchaseAt: new Date(2025, 1, 1) } }), settings, now });
  assert.equal(result.costSource, "average");
  assert.equal(result.lastUnitCost, 12);
  assert.equal(result.isCostStale, true);
});

test("onarım işaretli katalog maliyeti güvenilir sayılmaz", () => {
  const p = product({ averageCost: 13 });
  const [result] = calculateReorderSuggestions({ products: [p], supplierId: "s1", catalog: catalog([p], { p1: { lastUnitCost: 99, needsRepair: true } }), settings, now });
  assert.equal(result.catalogNeedsRepair, true);
  assert.equal(result.costSource, "average");
  assert.equal(result.lastUnitCost, 13);
});
