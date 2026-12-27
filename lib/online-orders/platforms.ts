/** Siparişleri panele kendiliğinden düşen platformlar. Değerler satış kanalı adlarıyla aynıdır. */
export type OnlinePlatform = "trendyol" | "yemeksepeti"

interface PlatformInfo {
  label: string
  shortLabel: string
  /** Veritabanı kimliklerinin ön eki; kayıtlar buna bağlı olduğu için değiştirilmemeli */
  idPrefix: string
  /** Otomatik iade kayıtlarında işlemi yapan */
  systemUser: string
}

export const PLATFORMS: Record<OnlinePlatform, PlatformInfo> = {
  trendyol: { label: "Trendyol Go", shortLabel: "Trendyol", idPrefix: "tgo", systemUser: "trendyol-go" },
  yemeksepeti: { label: "Yemeksepeti", shortLabel: "Yemeksepeti", idPrefix: "ys", systemUser: "yemeksepeti" },
}
