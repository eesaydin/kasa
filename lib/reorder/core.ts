import type {
  Product,
  ReorderDailyBucket,
  SupplierCatalog,
  SupplierCatalogProduct,
} from "@/types";

export const REORDER_STATS_SCHEMA_VERSION = 1;

export type ReorderDemandMode = "smart" | "30" | "60" | "90";
export type ReorderConfidence = "low" | "medium" | "high";
export type ReorderRiskFilter =
  | "all"
  | "out"
  | "week"
  | "month"
  | "rising";

export interface ReorderSettings {
  demandMode: ReorderDemandMode;
  targetDays: number;
  riskFilter: ReorderRiskFilter;
  includeNoDemand: boolean;
  includeOtherLastSupplier: boolean;
}

export interface ReorderPeriodMetric {
  quantity: number;
  transactions: number;
  dailyRate: number;
}

export interface ReorderSuggestion {
  productId: string;
  productName: string;
  category: string;
  unit: Product["unit"];
  currentStock: number;
  effectiveStock: number;
  q30: number;
  q60: number;
  q90: number;
  tx30: number;
  tx60: number;
  tx90: number;
  dailyRate: number;
  daysCover: number | null;
  targetStock: number;
  suggestedQuantity: number;
  confidence: ReorderConfidence;
  confidenceFactor: number;
  trendRatio: number | null;
  isRising: boolean;
  isOutOfStock: boolean;
  isOtherLastSupplier: boolean;
  lastSupplierId: string | null;
  lastPurchaseAt: Date | null;
  lastUnitCost: number;
  costSource: "supplier" | "average" | "missing";
  isCostStale: boolean;
  estimatedCost: number;
  catalogNeedsRepair: boolean;
  reasons: string[];
  childrenIncluded: number;
}

const MS_PER_DAY = 86_400_000;

export function getLocalDayKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `d${year}${month}${day}`;
}

export function dayKeyToDate(dayKey: string): Date | null {
  const match = /^d(\d{4})(\d{2})(\d{2})$/.exec(dayKey);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

export function aggregateReorderChanges(
  changes: Array<{ date: Date; quantityDelta?: number; transactionDelta?: number }>
) {
  const aggregated: Record<string, ReorderDailyBucket> = {};
  changes.forEach((change) => {
    const key = getLocalDayKey(change.date);
    const bucket = aggregated[key] || { q: 0, tx: 0 };
    bucket.q += change.quantityDelta || 0;
    bucket.tx += change.transactionDelta || 0;
    aggregated[key] = bucket;
  });
  return aggregated;
}

function asDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value === "object" && value && "toDate" in value && typeof (value as any).toDate === "function") {
    return (value as any).toDate();
  }
  const date = new Date(value as string | number);
  return Number.isNaN(date.getTime()) ? null : date;
}

function daysAgo(now: Date, days: number): Date {
  const value = new Date(now);
  value.setHours(0, 0, 0, 0);
  value.setDate(value.getDate() - (days - 1));
  return value;
}

function getWindowDenominator(product: Product, days: number, now: Date): number {
  if (Number(product.stock || 0) > 0) return days;
  const stockoutAt = asDate(product.reorderStats?.stockoutAt);
  if (!stockoutAt) return days;
  const start = daysAgo(now, days);
  if (stockoutAt < start || stockoutAt > now) return days;
  return Math.max(1, Math.ceil((stockoutAt.getTime() - start.getTime()) / MS_PER_DAY) + 1);
}

export function sumReorderPeriod(
  days: Record<string, ReorderDailyBucket> | undefined,
  periodDays: number,
  now = new Date()
): { quantity: number; transactions: number } {
  const start = daysAgo(now, periodDays);
  let quantity = 0;
  let transactions = 0;

  Object.entries(days || {}).forEach(([dayKey, bucket]) => {
    const date = dayKeyToDate(dayKey);
    if (!date || date < start || date > now) return;
    quantity += Math.max(0, Number(bucket?.q || 0));
    transactions += Math.max(0, Number(bucket?.tx || 0));
  });

  return { quantity, transactions };
}

function getMetric(product: Product, periodDays: number, now: Date): ReorderPeriodMetric {
  const total = sumReorderPeriod(product.reorderStats?.days, periodDays, now);
  const denominator = getWindowDenominator(product, periodDays, now);
  return {
    ...total,
    dailyRate: denominator > 0 ? total.quantity / denominator : 0,
  };
}

function mergeMetrics(base: ReorderPeriodMetric, extra: ReorderPeriodMetric, ratio: number) {
  base.quantity += extra.quantity * ratio;
  base.transactions += extra.transactions;
  base.dailyRate += extra.dailyRate * ratio;
}

function roundQuantity(value: number, unit: Product["unit"]): number {
  if (value <= 0) return 0;
  if (unit === "kg") return Math.ceil(value * 100) / 100;
  return Math.ceil(value);
}

function getConfidence(quantity: number, transactions: number): { level: ReorderConfidence; factor: number } {
  const averagePerTransaction = transactions > 0 ? quantity / transactions : quantity;
  if (transactions <= 2 || averagePerTransaction >= 5) return { level: "low", factor: 0.5 };
  if (transactions <= 7) return { level: "medium", factor: 0.8 };
  return { level: "high", factor: 1 };
}

function getCatalogProduct(catalog: SupplierCatalog, productId: string): SupplierCatalogProduct | null {
  return catalog.products?.[productId] || null;
}

function passesRiskFilter(suggestion: ReorderSuggestion, filter: ReorderRiskFilter) {
  if (filter === "all") return true;
  if (filter === "out") return suggestion.isOutOfStock;
  if (filter === "week") return suggestion.daysCover !== null && suggestion.daysCover <= 7;
  if (filter === "month") return suggestion.daysCover !== null && suggestion.daysCover <= 30;
  return suggestion.isRising;
}

export function calculateReorderSuggestions({
  products,
  supplierId,
  catalog,
  settings,
  now = new Date(),
}: {
  products: Product[];
  supplierId: string;
  catalog: SupplierCatalog;
  settings: ReorderSettings;
  now?: Date;
}): ReorderSuggestion[] {
  const productById = new Map(products.map((product) => [product.id, product]));
  const childrenByParent = new Map<string, Product[]>();
  products.forEach((product) => {
    if (!product.parentProductId) return;
    const current = childrenByParent.get(product.parentProductId) || [];
    current.push(product);
    childrenByParent.set(product.parentProductId, current);
  });

  const suggestions: ReorderSuggestion[] = [];

  Object.keys(catalog.products || {}).forEach((productId) => {
    const product = productById.get(productId);
    if (!product || product.isArchived || product.isDeleted) return;
    // Ana ürün de katalogdaysa alt ürünü ayrıca önerme; talebi ana üründe ağırlıkla topluyoruz.
    if (product.parentProductId && catalog.products?.[product.parentProductId]) return;

    const m30 = getMetric(product, 30, now);
    const m60 = getMetric(product, 60, now);
    const m90 = getMetric(product, 90, now);
    let effectiveStock = Number(product.stock || 0);
    let childrenIncluded = 0;

    const children = childrenByParent.get(product.id) || [];
    if (children.length > 0 && Number(product.weight || 0) > 0) {
      children.forEach((child) => {
        const childWeight = Number(child.weight || 0);
        if (childWeight <= 0) return;
        const ratio = childWeight / Number(product.weight);
        mergeMetrics(m30, getMetric(child, 30, now), ratio);
        mergeMetrics(m60, getMetric(child, 60, now), ratio);
        mergeMetrics(m90, getMetric(child, 90, now), ratio);
        effectiveStock += Number(child.stock || 0) * ratio;
        childrenIncluded += 1;
      });
    }

    const dailyRate = settings.demandMode === "30"
      ? m30.dailyRate
      : settings.demandMode === "60"
        ? m60.dailyRate
        : settings.demandMode === "90"
          ? m90.dailyRate
          : m30.dailyRate * 0.55 + m60.dailyRate * 0.30 + m90.dailyRate * 0.15;
    const confidenceMetric = settings.demandMode === "30"
      ? m30
      : settings.demandMode === "60"
        ? m60
        : m90;
    const confidence = getConfidence(confidenceMetric.quantity, confidenceMetric.transactions);
    const targetStock = dailyRate * settings.targetDays;
    const suggestedQuantity = roundQuantity(
      Math.max(0, targetStock - effectiveStock) * confidence.factor,
      product.unit
    );
    const daysCover = dailyRate > 0 ? effectiveStock / dailyRate : null;
    const trendRatio = m90.dailyRate > 0 ? m30.dailyRate / m90.dailyRate : null;
    const isRising = trendRatio !== null && trendRatio >= 1.25 && m30.quantity > 0;
    const isOutOfStock = effectiveStock <= 0;
    const lastSupplierId = product.lastPurchaseSupplierId || product.supplierId || null;
    const isOtherLastSupplier = !!lastSupplierId && lastSupplierId !== supplierId;
    if (isOtherLastSupplier && !settings.includeOtherLastSupplier) return;
    if (!settings.includeNoDemand && m90.quantity <= 0) return;

    const catalogProduct = getCatalogProduct(catalog, product.id);
    const lastPurchaseAt = asDate(catalogProduct?.lastPurchaseAt);
    const supplierCost = catalogProduct?.needsRepair ? 0 : Number(catalogProduct?.lastUnitCost || 0);
    const averageCost = Number(product.averageCost || 0);
    const lastUnitCost = supplierCost > 0 ? supplierCost : averageCost;
    const costSource = supplierCost > 0 ? "supplier" : averageCost > 0 ? "average" : "missing";
    const isCostStale = !lastPurchaseAt || now.getTime() - lastPurchaseAt.getTime() > 180 * MS_PER_DAY;
    const reasons: string[] = [];
    if (isOutOfStock) reasons.push("Stok bitti");
    else if (daysCover !== null && daysCover <= 7) reasons.push("7 gün içinde bitebilir");
    else if (daysCover !== null && daysCover <= 30) reasons.push("30 gün içinde bitebilir");
    if (isRising) reasons.push("Satış hızı yükseliyor");
    if (confidence.level === "low") reasons.push("Düşük güven");
    if (isOtherLastSupplier) reasons.push("Son alım başka tedarikçiden");
    if (catalogProduct?.needsRepair) reasons.push("Katalog onarımı gerekli");

    const suggestion: ReorderSuggestion = {
      productId: product.id,
      productName: product.name,
      category: product.category,
      unit: product.unit,
      currentStock: Number(product.stock || 0),
      effectiveStock,
      q30: m30.quantity,
      q60: m60.quantity,
      q90: m90.quantity,
      tx30: m30.transactions,
      tx60: m60.transactions,
      tx90: m90.transactions,
      dailyRate,
      daysCover,
      targetStock,
      suggestedQuantity,
      confidence: confidence.level,
      confidenceFactor: confidence.factor,
      trendRatio,
      isRising,
      isOutOfStock,
      isOtherLastSupplier,
      lastSupplierId,
      lastPurchaseAt,
      lastUnitCost,
      costSource,
      isCostStale,
      estimatedCost: suggestedQuantity * lastUnitCost,
      catalogNeedsRepair: catalogProduct?.needsRepair === true,
      reasons,
      childrenIncluded,
    };

    const defaultEligible = suggestedQuantity > 0 && (
      isOutOfStock || (daysCover !== null && daysCover <= settings.targetDays) || isRising
    );
    if (!defaultEligible || !passesRiskFilter(suggestion, settings.riskFilter)) return;
    suggestions.push(suggestion);
  });

  return suggestions.sort((a, b) => {
    if (a.isOutOfStock !== b.isOutOfStock) return a.isOutOfStock ? -1 : 1;
    const aCover = a.daysCover ?? Number.POSITIVE_INFINITY;
    const bCover = b.daysCover ?? Number.POSITIVE_INFINITY;
    return aCover - bCover || b.q30 - a.q30 || a.productName.localeCompare(b.productName, "tr");
  });
}
