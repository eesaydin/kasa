import { Product } from "@/types"
import { ProductGroup } from "@/lib/utils/product-grouping"
import {
  SearchField,
  SearchResult,
  compactSearchText,
  filterAndRankItems,
  normalizeBarcode,
  normalizeSearchText,
  rankItems,
} from "@/lib/search/core"

export type ProductSearchMode = "pos" | "products" | "stock" | "modal" | "admin" | "barcode"

export interface ProductSearchOptions {
  mode?: ProductSearchMode
  limit?: number
  includeInactive?: boolean
  filters?: Array<(product: Product) => boolean>
  sort?: (a: Product, b: Product) => number
  salesRankByProductId?: Map<string, number>
}

const productFields: SearchField<Product>[] = [
  {
    key: "barcode",
    weight: 14,
    getValue: (product) => product.barcode,
  },
  {
    key: "name",
    weight: 10,
    getValue: (product) => product.name,
  },
  {
    key: "category",
    weight: 4,
    getValue: (product) => product.category,
  },
  {
    key: "unit",
    weight: 1,
    getValue: (product) => product.unit,
  },
]

const productNameSort = (a: Product, b: Product) => a.name.localeCompare(b.name, "tr")

const defaultProductSort = (mode: ProductSearchMode) => (a: Product, b: Product) => {
  if (mode === "pos") {
    if (a.stock > 0 && b.stock <= 0) return -1
    if (a.stock <= 0 && b.stock > 0) return 1
  }

  return productNameSort(a, b)
}

const isSearchableProduct = (product: Product, includeInactive: boolean) =>
  includeInactive || (!product.isArchived && !product.isDeleted)

function applyProductFilters(products: Product[], options: ProductSearchOptions) {
  const includeInactive = options.includeInactive ?? false
  return products.filter((product) => {
    if (!isSearchableProduct(product, includeInactive)) return false
    return options.filters?.every((filter) => filter(product)) ?? true
  })
}

function getProductSalesRank(product: Product, salesRankByProductId?: Map<string, number>) {
  return Math.max(0, salesRankByProductId?.get(product.id) || 0)
}

function barcodeValueMatchesQuery(barcode: unknown, query: string) {
  const barcodeText = compactSearchText(barcode)
  const queryText = compactSearchText(query)

  if (!barcodeText || !queryText) return false
  if (barcodeText === queryText) return true

  const queryBarcode = normalizeBarcode(query)
  if (!queryBarcode || queryText !== queryBarcode) return false

  return normalizeBarcode(barcode) === queryBarcode
}

function isLikelyBarcodeQuery(query: string) {
  const queryBarcode = normalizeBarcode(query)
  const queryText = compactSearchText(query)

  return queryBarcode.length >= 8 && queryText === queryBarcode
}

function barcodeValueContainsQuery(barcode: unknown, query: string) {
  const barcodeText = compactSearchText(barcode)
  const queryText = compactSearchText(query)

  if (!barcodeText || !queryText) return false
  if (barcodeText.includes(queryText)) return true
  if (!isLikelyBarcodeQuery(query)) return false

  return normalizeBarcode(barcode).includes(normalizeBarcode(query))
}

function getExactBarcodeMatches(products: Product[], query: string) {
  return products.filter((product) => barcodeValueMatchesQuery(product.barcode, query))
}

function getBarcodeFieldMatches(products: Product[], query: string) {
  return products.filter((product) => barcodeValueContainsQuery(product.barcode, query))
}

function compareProductsByBusinessRank(
  a: Product,
  b: Product,
  mode: ProductSearchMode,
  salesRankByProductId: Map<string, number> | undefined,
  sort: (a: Product, b: Product) => number
) {
  const businessDiff =
    productBusinessRank(b, mode, salesRankByProductId) -
    productBusinessRank(a, mode, salesRankByProductId)

  return businessDiff || sort(a, b)
}

function sortProductsByBusinessRank(
  products: Product[],
  mode: ProductSearchMode,
  salesRankByProductId: Map<string, number> | undefined,
  sort: (a: Product, b: Product) => number
) {
  const compare = (a: Product, b: Product) =>
    compareProductsByBusinessRank(a, b, mode, salesRankByProductId, sort)

  if (mode !== "pos") return [...products].sort(compare)

  const inStock = products.filter((product) => product.stock > 0).sort(compare)
  const outOfStock = products.filter((product) => product.stock <= 0).sort(compare)

  return [...inStock, ...outOfStock]
}

function productRelevanceBoost(product: Product, query: string) {
  const queryBarcode = normalizeBarcode(query)
  const productBarcode = normalizeBarcode(product.barcode)
  const queryText = normalizeSearchText(query)
  const queryCompact = compactSearchText(query)
  const nameText = normalizeSearchText(product.name)
  const nameCompact = compactSearchText(product.name)
  let boost = 0

  if (queryBarcode && productBarcode) {
    if (productBarcode === queryBarcode) boost += 5000
    else if (productBarcode.startsWith(queryBarcode)) boost += 1700
    else if (productBarcode.includes(queryBarcode)) boost += 500
  }

  if (queryText && (nameText === queryText || nameCompact === queryCompact)) {
    boost += 900
  } else if (queryText && nameText.startsWith(queryText)) {
    boost += 350
  }

  return boost
}

function productBusinessRank(
  product: Product,
  mode: ProductSearchMode,
  salesRankByProductId?: Map<string, number>
) {
  let rank = getProductSalesRank(product, salesRankByProductId)

  if (mode === "pos") {
    if (product.parentProductId) rank += 15
  } else if (product.stock > 0) {
    rank += 1000
  }

  return rank
}

export function rankProducts(
  products: Product[],
  query: string,
  options: ProductSearchOptions = {}
): SearchResult<Product>[] {
  const mode = options.mode || "products"
  const filtered = applyProductFilters(products, options)
  const sort = options.sort || defaultProductSort(mode)
  const exactBarcodeMatches = getExactBarcodeMatches(filtered, query)
  const candidates = exactBarcodeMatches.length > 0
    ? exactBarcodeMatches
    : isLikelyBarcodeQuery(query)
      ? getBarcodeFieldMatches(filtered, query)
      : filtered

  if (candidates.length === 0) return []

  const rankCandidates = (items: Product[]) =>
    rankItems(items, query, productFields, {
      tieBreaker: sort,
      boost: (product) => productRelevanceBoost(product, query),
      businessRank: (product) => productBusinessRank(product, mode, options.salesRankByProductId),
    })

  const ranked = mode === "pos"
    ? [
        ...rankCandidates(candidates.filter((product) => product.stock > 0)),
        ...rankCandidates(candidates.filter((product) => product.stock <= 0)),
      ]
    : rankCandidates(candidates)

  return typeof options.limit === "number" ? ranked.slice(0, options.limit) : ranked
}

export function searchProducts(
  products: Product[],
  query: string,
  options: ProductSearchOptions = {}
): Product[] {
  const mode = options.mode || "products"
  const filtered = applyProductFilters(products, options)
  const sort = options.sort || defaultProductSort(mode)

  if (!normalizeSearchText(query) && !normalizeBarcode(query)) {
    const sorted = sortProductsByBusinessRank(
      filtered,
      mode,
      options.salesRankByProductId,
      sort
    )
    return typeof options.limit === "number" ? sorted.slice(0, options.limit) : sorted
  }

  return rankProducts(filtered, query, {
    ...options,
    includeInactive: true,
  }).map((result) => result.item)
}

export function findBarcodeMatches(
  products: Product[],
  barcode: string,
  options: ProductSearchOptions = {}
): Product[] {
  if (!compactSearchText(barcode)) return []

  const mode = options.mode || "barcode"
  const sort = options.sort || defaultProductSort(mode)

  return sortProductsByBusinessRank(
    getExactBarcodeMatches(applyProductFilters(products, options), barcode),
    mode,
    options.salesRankByProductId,
    sort
  )
}

export function findBestProductMatch(
  products: Product[],
  query: string,
  options: ProductSearchOptions = {}
): SearchResult<Product> | null {
  const [best] = rankProducts(products, query, {
    mode: options.mode || "pos",
    limit: 1,
    includeInactive: options.includeInactive,
    filters: options.filters,
    sort: options.sort,
    salesRankByProductId: options.salesRankByProductId,
  })

  return best || null
}

const groupFields: SearchField<ProductGroup>[] = [
  {
    key: "product_barcode",
    weight: 14,
    getValue: (group) => group.product.barcode,
  },
  {
    key: "product_name",
    weight: 10,
    getValue: (group) => group.product.name,
  },
  {
    key: "product_category",
    weight: 4,
    getValue: (group) => group.product.category,
  },
  {
    key: "child_barcode",
    weight: 12,
    getValue: (group) => group.children.map((child) => child.barcode || ""),
  },
  {
    key: "child_name",
    weight: 8,
    getValue: (group) => group.children.map((child) => child.name),
  },
  {
    key: "child_category",
    weight: 3,
    getValue: (group) => group.children.map((child) => child.category),
  },
]

export function searchProductGroups(
  groups: ProductGroup[],
  query: string,
  options: {
    limit?: number
    sort?: (a: ProductGroup, b: ProductGroup) => number
    salesRankByProductId?: Map<string, number>
  } = {}
): ProductGroup[] {
  const getGroupBusinessRank = (group: ProductGroup) => {
    const groupProducts = [group.product, ...group.children]
    const salesRank = groupProducts.reduce(
      (sum, product) => sum + getProductSalesRank(product, options.salesRankByProductId),
      0
    )
    const hasStock = groupProducts.some((product) => product.stock > 0)
    return salesRank + (hasStock ? 1000 : 0)
  }

  const groupHasExactBarcodeMatch = (group: ProductGroup) =>
    barcodeValueMatchesQuery(group.product.barcode, query) ||
    group.children.some((child) => barcodeValueMatchesQuery(child.barcode, query))

  const groupHasBarcodeFieldMatch = (group: ProductGroup) =>
    barcodeValueContainsQuery(group.product.barcode, query) ||
    group.children.some((child) => barcodeValueContainsQuery(child.barcode, query))

  if (!normalizeSearchText(query) && !normalizeBarcode(query)) {
    const sorted = [...groups].sort((a, b) => {
      const businessDiff = getGroupBusinessRank(b) - getGroupBusinessRank(a)
      return businessDiff || (options.sort ? options.sort(a, b) : 0)
    })
    return typeof options.limit === "number" ? sorted.slice(0, options.limit) : sorted
  }

  const exactBarcodeGroups = groups.filter(groupHasExactBarcodeMatch)
  const candidates = exactBarcodeGroups.length > 0
    ? exactBarcodeGroups
    : isLikelyBarcodeQuery(query)
      ? groups.filter(groupHasBarcodeFieldMatch)
      : groups

  if (candidates.length === 0) return []

  return filterAndRankItems(candidates, query, groupFields, {
    limit: options.limit,
    tieBreaker: options.sort,
    boost: (group) => {
      const productBoost = productRelevanceBoost(group.product, query)
      const childBoost = group.children.some((child) => barcodeValueMatchesQuery(child.barcode, query))
        ? 3000
        : 0

      return productBoost + childBoost
    },
    businessRank: getGroupBusinessRank,
  }).map((result) => result.item)
}
