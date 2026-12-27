import { Customer, Expense, Log, Sale, Supplier } from "@/types"
import { SearchField, filterAndRankItems, normalizeSearchText } from "@/lib/search/core"

const nameSort = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name, "tr")

function searchWithFields<T>(
  items: T[],
  query: string,
  fields: SearchField<T>[],
  options: { limit?: number; sort?: (a: T, b: T) => number } = {}
): T[] {
  if (!normalizeSearchText(query)) {
    const sorted = options.sort ? [...items].sort(options.sort) : items
    return typeof options.limit === "number" ? sorted.slice(0, options.limit) : sorted
  }

  return filterAndRankItems(items, query, fields, {
    limit: options.limit,
    tieBreaker: options.sort,
  }).map((result) => result.item)
}

export function searchCustomers(
  customers: Customer[],
  query: string,
  options: { limit?: number; sort?: (a: Customer, b: Customer) => number } = {}
) {
  return searchWithFields(
    customers,
    query,
    [
      { key: "name", weight: 10, getValue: (customer) => customer.name },
      { key: "phone", weight: 8, getValue: (customer) => customer.phone },
    ],
    { sort: options.sort || nameSort, limit: options.limit }
  )
}

export function searchSuppliers(
  suppliers: Supplier[],
  query: string,
  options: { limit?: number; sort?: (a: Supplier, b: Supplier) => number } = {}
) {
  return searchWithFields(
    suppliers,
    query,
    [
      { key: "name", weight: 10, getValue: (supplier) => supplier.name },
      { key: "phone", weight: 8, getValue: (supplier) => supplier.phone },
      { key: "email", weight: 4, getValue: (supplier) => supplier.email },
    ],
    { sort: options.sort || nameSort, limit: options.limit }
  )
}

export function searchSales(
  sales: Sale[],
  query: string,
  options: { limit?: number; sort?: (a: Sale, b: Sale) => number } = {}
) {
  return searchWithFields(
    sales,
    query,
    [
      { key: "id", weight: 10, getValue: (sale) => sale.id },
      { key: "onlineOrderNumber", weight: 10, getValue: (sale) => sale.onlineOrderNumber },
      { key: "customer", weight: 8, getValue: (sale) => sale.customerName },
      { key: "products", weight: 7, getValue: (sale) => sale.items.map((item) => item.productName) },
      { key: "payment", weight: 3, getValue: (sale) => sale.paymentType },
      { key: "channel", weight: 3, getValue: (sale) => [sale.channel || "pos", sale.channelNote || ""] },
      { key: "amount", weight: 1, getValue: (sale) => String(sale.totalAmount) },
    ],
    options
  )
}

export function searchExpenses(
  expenses: Expense[],
  query: string,
  labels: {
    getCategoryLabel?: (category: Expense["category"]) => string
    getPaymentSourceLabel?: (source: Expense["paymentSource"]) => string
  } = {},
  options: { limit?: number; sort?: (a: Expense, b: Expense) => number } = {}
) {
  return searchWithFields(
    expenses,
    query,
    [
      { key: "description", weight: 10, getValue: (expense) => expense.description },
      {
        key: "category",
        weight: 5,
        getValue: (expense) => [
          expense.category,
          labels.getCategoryLabel?.(expense.category) || "",
        ],
      },
      {
        key: "paymentSource",
        weight: 3,
        getValue: (expense) => [
          expense.paymentSource,
          labels.getPaymentSourceLabel?.(expense.paymentSource) || "",
        ],
      },
      { key: "amount", weight: 1, getValue: (expense) => String(expense.amount) },
    ],
    options
  )
}

export function searchLogs(
  logs: Log[],
  query: string,
  options: { limit?: number; sort?: (a: Log, b: Log) => number } = {}
) {
  return searchWithFields(
    logs,
    query,
    [
      { key: "description", weight: 10, getValue: (log) => log.description },
      { key: "type", weight: 5, getValue: (log) => log.type },
      { key: "user", weight: 2, getValue: (log) => log.userId },
    ],
    options
  )
}
