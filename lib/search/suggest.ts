import type { Product } from "../../types/index.ts"
import { normalizeBarcode, normalizeSearchText } from "./core.ts"

// Standart arama, yazılan her kelimenin üründe geçmesini ister. Platformdaki adlar ise çoğu zaman
// fazladan kelime taşır ("ali ahmet mehmet" ↔ "ahmet mehmet"). Burada ortak kelimeler tartılır,
// fazla veya eksik kelimeler ürünü elemez, yalnızca sırasını düşürür.

type SuggestableProduct = Pick<Product, "id" | "name" | "barcode">

export interface ProductSuggestion<T> {
  product: T
  /** 0-1 arası; barkod eşleşmesinde 1 */
  score: number
  matchKind: "barcode" | "name"
}

export interface ParsedName {
  words: string[]
  /** Ortak birime çevrilmiş ölçüler: "1,5 kg" ve "1500 gr" aynı değere gelir */
  sizes: string[]
}

const UNIT_FACTORS: Record<string, [string, number]> = {
  kg: ["gr", 1000], kilo: ["gr", 1000], gr: ["gr", 1], g: ["gr", 1], gram: ["gr", 1],
  lt: ["ml", 1000], l: ["ml", 1000], litre: ["ml", 1000], ml: ["ml", 1], cl: ["ml", 10],
  cm: ["mm", 10], mm: ["mm", 1],
}
const SIZE_PATTERN = /(\d+(?:[.,]\d+)?)\s*(kg|kilo|gram|gr|g|litre|lt|l|ml|cl|cm|mm)(?![a-zçğıöşü])/gi

const MIN_SCORE = 0.12
const SIZE_CONFLICT_FACTOR = 0.8
const SIZE_MATCH_BONUS = 0.08

export function parseName(value: string): ParsedName {
  const sizes: string[] = []
  const rest = value.replace(SIZE_PATTERN, (_, amount: string, unit: string) => {
    const [base, factor] = UNIT_FACTORS[unit.toLowerCase()]
    sizes.push(`${Math.round(Number(amount.replace(",", ".")) * factor)}${base}`)
    return " "
  })
  return { words: Array.from(new Set(normalizeSearchText(rest).split(" ").filter(Boolean))), sizes }
}

function withinDistance(a: string, b: string, limit: number): boolean {
  if (Math.abs(a.length - b.length) > limit) return false
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i]
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    previous = current
  }
  return previous[b.length] <= limit
}

function wordSimilarity(query: string, word: string): number {
  if (query === word) return 1
  if (/^\d+$/.test(query) || /^\d+$/.test(word)) return 0
  const shorter = Math.min(query.length, word.length)
  // Ek almış veya yarım yazılmış kelime: "mama" ↔ "mamasi", "ked" ↔ "kedi"
  if (shorter >= 2 && word.startsWith(query)) return 0.65 + 0.3 * (query.length / word.length)
  if (shorter >= 3 && query.startsWith(word)) return 0.65 + 0.3 * (word.length / query.length)
  if (shorter >= 5 && withinDistance(query, word, shorter >= 8 ? 2 : 1)) return 0.75
  return 0
}

/** Baştaki sıfırlar yok sayılır: aynı ürün 13 ve 14 haneli barkodla gelebilir. */
const barcodeKey = (value: unknown) => normalizeBarcode(value).replace(/^0+/, "")

/**
 * Ürünleri verilen ada (ve varsa barkoda) en yakından uzağa sıralar.
 * Barkodu tutan ürünler her zaman en üsttedir.
 */
export function createProductSuggester<T extends SuggestableProduct>(products: T[]) {
  const entries = products.map((product) => ({ product, ...parseName(product.name), barcode: barcodeKey(product.barcode) }))
  const frequency = new Map<string, number>()
  entries.forEach((entry) => entry.words.forEach((word) => frequency.set(word, (frequency.get(word) || 0) + 1)))
  // Az üründe geçen kelime (marka, çeşit) "kedi", "mama" gibi yaygın kelimelerden daha belirleyicidir.
  const weight = (word: string) => Math.log(1 + entries.length / (frequency.get(word) || 1)) + 0.2

  // Aynı kelime yüzlerce adda geçtiği için benzerlik her ad için değil, her kelime için bir kez hesaplanır.
  const similarWords = new Map<string, Map<string, number>>()
  const similarTo = (word: string) => {
    let similar = similarWords.get(word)
    if (!similar) {
      similar = new Map()
      for (const candidate of frequency.keys()) {
        const similarity = wordSimilarity(word, candidate)
        if (similarity > 0) similar.set(candidate, similarity)
      }
      similarWords.set(word, similar)
    }
    return similar
  }

  return (name: string, barcode?: string | null): ProductSuggestion<T>[] => {
    const query = parseName(name)
    const queryBarcode = barcodeKey(barcode)
    const typedBarcode = /^[\d\s]+$/.test(name.trim()) ? barcodeKey(name) : ""

    return entries
      .map((entry): ProductSuggestion<T> => {
        if (entry.barcode && (entry.barcode === queryBarcode || entry.barcode === typedBarcode)) {
          return { product: entry.product, score: 1, matchKind: "barcode" }
        }
        if (typedBarcode.length >= 4 && entry.barcode.includes(typedBarcode)) {
          return { product: entry.product, score: 0.9, matchKind: "name" }
        }

        let matched = 0
        let missingInProduct = 0
        const matchedWords = new Set<string>()
        for (const word of query.words) {
          const similar = similarTo(word)
          let best = 0
          let bestWord = ""
          for (const candidate of entry.words) {
            const similarity = similar.get(candidate) ?? 0
            if (similarity > best) {
              best = similarity
              bestWord = candidate
            }
          }
          if (best > 0 && !matchedWords.has(bestWord)) {
            matchedWords.add(bestWord)
            matched += best * weight(bestWord)
          } else if (best === 0) {
            // Panelde hiç geçmeyen kelime ayırt edici değildir, az ceza verir.
            missingInProduct += frequency.has(word) ? weight(word) : 1
          }
        }

        const sizeMatch = query.sizes.some((size) => entry.sizes.includes(size))
        if (matched === 0) return { product: entry.product, score: sizeMatch && query.words.length === 0 ? 0.5 : 0, matchKind: "name" }

        const missingInQuery = entry.words
          .filter((word) => !matchedWords.has(word))
          .reduce((sum, word) => sum + weight(word), 0)
        let score = matched / (matched + 0.5 * missingInQuery + 0.35 * missingInProduct)
        if (sizeMatch) score += SIZE_MATCH_BONUS
        else if (query.sizes.length > 0 && entry.sizes.length > 0) score *= SIZE_CONFLICT_FACTOR
        return { product: entry.product, score: Math.min(score, 0.99), matchKind: "name" }
      })
      .filter((suggestion) => suggestion.score >= MIN_SCORE)
      .sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name, "tr"))
  }
}
