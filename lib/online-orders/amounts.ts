// Onay ekranındaki komisyon alanları: oran, kesinti ve net tutar birbirine bağlıdır.

export type AmountField = "rate" | "commission" | "net"
export type Amounts = Record<AmountField, string>

/** "1.234,50", "1234,5" ve "1234.5" yazımlarını okur; okunamazsa NaN */
export function parseDecimal(value: string): number {
  const text = value.trim()
  if (!/^\d[\d.,]*$/.test(text)) return NaN
  return Number(text.includes(",") ? text.replace(/\./g, "").replace(",", ".") : text)
}

export const formatDecimal = (value: number, digits = 2) => String(Number(value.toFixed(digits))).replace(".", ",")
const formatMoney = (value: number) => value.toFixed(2).replace(".", ",")

/** Kullanıcının değiştirdiği alanı olduğu gibi tutar, diğer ikisini platform tutarına göre hesaplar. */
export function updateAmounts(current: Amounts, gross: number, field: AmountField, value: string): Amounts {
  const next = { ...current, [field]: value }
  const amount = parseDecimal(value)
  if (!Number.isFinite(amount) || gross <= 0) return next

  const net = Number((field === "rate" ? gross * (1 - amount / 100) : field === "commission" ? gross - amount : amount).toFixed(2))
  // Geçersiz tutar yazılırken diğer alanlar boş kalır; onay düğmesi de kapalıdır.
  const valid = net > 0 && net <= gross
  if (field !== "rate") next.rate = valid ? formatDecimal(((gross - net) / gross) * 100) : ""
  if (field !== "commission") next.commission = valid ? formatMoney(gross - net) : ""
  if (field !== "net") next.net = valid ? formatMoney(net) : ""
  return next
}

export const initialAmounts = (gross: number, rate: number) =>
  updateAmounts({ rate: "", commission: "", net: "" }, gross, "rate", formatDecimal(rate * 100))
