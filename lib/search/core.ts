export interface SearchResult<T> {
  item: T
  score: number
  matchedFields: string[]
  matchKind: string
  businessRank?: number
}

export interface SearchField<T> {
  key: string
  weight: number
  getValue: (item: T) => string | string[] | null | undefined
}

export interface RankItemsOptions<T> {
  limit?: number
  includeZeroScore?: boolean
  boost?: (item: T, result: SearchResult<T>) => number
  businessRank?: (item: T, result: SearchResult<T>) => number
  businessRankBucketSize?: number
  tieBreaker?: (a: T, b: T) => number
}

interface FieldScore {
  score: number
  kind: string
}

const SEARCH_CHAR_MAP: Record<string, string> = {
  İ: "i",
  I: "i",
  ı: "i",
  Ş: "s",
  ş: "s",
  Ğ: "g",
  ğ: "g",
  Ü: "u",
  ü: "u",
  Ö: "o",
  ö: "o",
  Ç: "c",
  ç: "c",
}

const KIND_PRIORITY: Record<string, number> = {
  exact: 7,
  prefix: 6,
  token_exact: 5,
  token_prefix: 4,
  contains: 3,
  token_contains: 2,
  typo: 1,
  none: 0,
}

export function normalizeSearchText(value: unknown): string {
  if (value === null || value === undefined) return ""

  return String(value)
    .replace(/[İIıŞşĞğÜüÖöÇç]/g, (char) => SEARCH_CHAR_MAP[char] || char)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

export function normalizeBarcode(value: unknown): string {
  if (value === null || value === undefined) return ""
  return String(value).replace(/\D+/g, "")
}

export function normalizeIdentifier(value: unknown): string {
  return normalizeBarcode(value) || normalizeSearchText(value).replace(/\s+/g, "")
}

export function tokenizeSearchQuery(value: unknown): string[] {
  const normalized = normalizeSearchText(value)
  if (!normalized) return []
  return Array.from(new Set(normalized.split(" ").filter(Boolean)))
}

export function compactSearchText(value: unknown): string {
  return normalizeSearchText(value).replace(/\s+/g, "")
}

function normalizeValues(value: string | string[] | null | undefined): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) => (item === null || item === undefined ? "" : String(item)))
      .filter(Boolean)
  }

  if (value === null || value === undefined) return []
  const text = String(value)
  return text ? [text] : []
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0
  if (!a) return b.length
  if (!b) return a.length

  const previous = Array.from({ length: b.length + 1 }, (_, index) => index)
  const current = new Array<number>(b.length + 1)

  for (let i = 1; i <= a.length; i++) {
    current[0] = i

    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      current[j] = Math.min(
        current[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] + cost
      )
    }

    for (let j = 0; j <= b.length; j++) {
      previous[j] = current[j]
    }
  }

  return previous[b.length]
}

function tokenTypoMatches(queryTokens: string[], fieldTokens: string[]): boolean {
  if (queryTokens.length === 0 || fieldTokens.length === 0) return false

  return queryTokens.every((queryToken) => {
    if (queryToken.length < 4) return false
    if (/^\d+$/.test(queryToken)) return false

    return fieldTokens.some((fieldToken) => {
      if (/^\d+$/.test(fieldToken)) return false

      const lengthDiff = Math.abs(queryToken.length - fieldToken.length)
      const maxDistance = queryToken.length >= 7 ? 2 : 1

      if (lengthDiff > maxDistance) return false
      if (fieldToken.startsWith(queryToken.slice(0, 2))) {
        return levenshteinDistance(queryToken, fieldToken) <= maxDistance
      }

      return false
    })
  })
}

function scoreNormalizedValue(
  normalizedValue: string,
  normalizedQuery: string,
  queryTokens: string[],
  queryCompact: string
): FieldScore {
  if (!normalizedQuery || !normalizedValue) {
    return { score: 0, kind: "none" }
  }

  const valueCompact = normalizedValue.replace(/\s+/g, "")
  const valueTokens = normalizedValue.split(" ").filter(Boolean)

  if (normalizedValue === normalizedQuery || valueCompact === queryCompact) {
    return { score: 1000, kind: "exact" }
  }

  if (normalizedValue.startsWith(normalizedQuery) || valueCompact.startsWith(queryCompact)) {
    return { score: 820, kind: "prefix" }
  }

  if (
    queryTokens.length > 0 &&
    queryTokens.every((token) => valueTokens.includes(token))
  ) {
    return { score: 700 + queryTokens.length * 12, kind: "token_exact" }
  }

  if (
    queryTokens.length > 0 &&
    queryTokens.every((token) => valueTokens.some((valueToken) => valueToken.startsWith(token)))
  ) {
    return { score: 610 + queryTokens.length * 10, kind: "token_prefix" }
  }

  if (normalizedValue.includes(normalizedQuery) || valueCompact.includes(queryCompact)) {
    return { score: 470, kind: "contains" }
  }

  if (
    queryTokens.length > 0 &&
    queryTokens.every((token) => valueTokens.some((valueToken) => valueToken.includes(token)))
  ) {
    return { score: 340 + queryTokens.length * 8, kind: "token_contains" }
  }

  if (tokenTypoMatches(queryTokens, valueTokens)) {
    return { score: 210 + queryTokens.length * 6, kind: "typo" }
  }

  return { score: 0, kind: "none" }
}

function compareSearchResults<T>(
  a: SearchResult<T>,
  b: SearchResult<T>,
  businessRankBucketSize?: number,
  tieBreaker?: (a: T, b: T) => number
) {
  if (businessRankBucketSize && businessRankBucketSize > 0) {
    const aBucket = Math.floor(a.score / businessRankBucketSize)
    const bBucket = Math.floor(b.score / businessRankBucketSize)
    if (bBucket !== aBucket) return bBucket - aBucket

    const businessDiff = (b.businessRank || 0) - (a.businessRank || 0)
    if (businessDiff !== 0) return businessDiff
  }

  if (b.score !== a.score) return b.score - a.score

  const kindDiff = (KIND_PRIORITY[b.matchKind] || 0) - (KIND_PRIORITY[a.matchKind] || 0)
  if (kindDiff !== 0) return kindDiff

  return tieBreaker ? tieBreaker(a.item, b.item) : 0
}

export function rankItems<T>(
  items: T[],
  query: string,
  fields: SearchField<T>[],
  options: RankItemsOptions<T> = {}
): SearchResult<T>[] {
  const normalizedQuery = normalizeSearchText(query)
  const queryTokens = tokenizeSearchQuery(query)
  const queryCompact = compactSearchText(query)

  if (!normalizedQuery && !queryCompact) {
    const emptyResults = items.map((item) => ({
      item,
      score: 0,
      matchedFields: [],
      matchKind: "none",
    }))

    if (options.tieBreaker) {
      emptyResults.sort((a, b) => options.tieBreaker!(a.item, b.item))
    }

    return typeof options.limit === "number"
      ? emptyResults.slice(0, options.limit)
      : emptyResults
  }

  const results = items
    .map((item): SearchResult<T> => {
      let score = 0
      let matchKind = "none"
      const matchedFields = new Set<string>()

      fields.forEach((field) => {
        let bestFieldScore: FieldScore = { score: 0, kind: "none" }

        normalizeValues(field.getValue(item)).forEach((rawValue) => {
          const normalizedValue = normalizeSearchText(rawValue)
          const fieldScore = scoreNormalizedValue(
            normalizedValue,
            normalizedQuery,
            queryTokens,
            queryCompact
          )

          if (
            fieldScore.score > bestFieldScore.score ||
            (fieldScore.score === bestFieldScore.score &&
              (KIND_PRIORITY[fieldScore.kind] || 0) > (KIND_PRIORITY[bestFieldScore.kind] || 0))
          ) {
            bestFieldScore = fieldScore
          }
        })

        if (bestFieldScore.score > 0) {
          score += bestFieldScore.score * field.weight
          matchedFields.add(field.key)

          if ((KIND_PRIORITY[bestFieldScore.kind] || 0) > (KIND_PRIORITY[matchKind] || 0)) {
            matchKind = bestFieldScore.kind
          }
        }
      })

      const result = {
        item,
        score,
        matchedFields: Array.from(matchedFields),
        matchKind,
      }

      return result
    })
    .filter((result) => options.includeZeroScore || result.score > 0)
    .map((result) => {
      const boost = options.boost?.(result.item, result) || 0
      const boostedResult = { ...result, score: result.score + boost }
      const businessRank = options.businessRank?.(result.item, boostedResult) || 0
      return { ...boostedResult, businessRank }
    })
    .sort((a, b) =>
      compareSearchResults(
        a,
        b,
        options.businessRank ? options.businessRankBucketSize ?? 1000 : undefined,
        options.tieBreaker
      )
    )

  return typeof options.limit === "number" ? results.slice(0, options.limit) : results
}

export function filterAndRankItems<T>(
  items: T[],
  query: string,
  fields: SearchField<T>[],
  options: Omit<RankItemsOptions<T>, "includeZeroScore"> = {}
): SearchResult<T>[] {
  return rankItems(items, query, fields, {
    ...options,
    includeZeroScore: false,
  })
}
