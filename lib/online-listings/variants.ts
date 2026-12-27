import { parseName } from "../search/suggest.ts"

// Mağaza panelde tek stok tuttuğu ürünü platformlarda renk renk, tat tat açabiliyor.
// İki ilanın adı yalnızca renk veya tatta ayrılıyorsa aynı ürünün çeşidi olabilir.

const COLORS =
  "pembe mavi kirmizi yesil sari siyah beyaz mor turuncu gri kahverengi kahve lacivert turkuaz fusya krem bej bordo lila seffaf eflatun fume haki gold gumus altin acik koyu neon pink blue red green yellow black white purple orange grey gray brown"
const FLAVORS =
  "somon tavuk pilic sigir dana kuzu hindi ordek ton balik okyanus karides biftek ciger peynir sut vanilya cilek muz elma havuc bal tavsan geyik av sardalya uskumru alabalik hamsi yengec jambon sebze pirinc et bezelye kabak ispanak yaban mersin nane limon lavanta kakao cikolata meyve orman portakal seftali kavun karpuz pastirma sucuk iskembe salmon chicken beef lamb turkey duck tuna fish shrimp crab cheese liver rabbit milk"
const FILLERS = "ve ile and with flavored flavoured renk renkli aroma aromali tat tatli cesit cesni li lu"

/** Bunlardan biri farklıysa çeşit değil, ayrı üründür */
const DISTINCT = new Set(
  ("kedi kopek kus balik tavsan hamster paraket papagan kanarya muhabbet cat cats dog dogs bird yavru yetiskin yasli kitten puppy adult senior junior " +
    "kisirlastirilmis sterilised sterilized small medium large mini maxi kucuk orta buyuk").split(" ")
)

const FLAVOR_OR_COLOR = new RegExp(`^(${[...COLORS.split(" "), ...FLAVORS.split(" ")].join("|")})(li|lu|si|su|i|u|eti|etli)?$`)
const filler = new Set(FILLERS.split(" "))

/** Bu kadar kelimesi ortak olmayan adlar farklı ürün sayılır */
const MIN_OVERLAP = 0.8
const MIN_COMMON_WORDS = 2
/** Panelde tek satış fiyatı olduğundan çeşitlerin fiyatı birbirine yakındır */
const MAX_PRICE_RATIO = 1.25

export interface VariantName {
  base: string[]
  sizes: string
  price: number
}

export function parseVariant({ title, price }: { title: string; price: number }): VariantName {
  const { words, sizes } = parseName(title)
  return {
    base: words.filter((word) => !filler.has(word) && !FLAVOR_OR_COLOR.test(word)),
    sizes: sizes.sort().join("|"),
    price,
  }
}

/** Yalnızca rengi veya tadı farklı olan ilanlar */
export function areVariants(a: VariantName, b: VariantName): boolean {
  if (a.sizes !== b.sizes) return false
  if (a.price > 0 && b.price > 0 && Math.max(a.price, b.price) / Math.min(a.price, b.price) > MAX_PRICE_RATIO) return false
  const common = a.base.filter((word) => b.base.includes(word)).length
  if (common < MIN_COMMON_WORDS) return false
  // Numara, model ve beden ("xl", "2") ayrı ürün demektir.
  const different = [...a.base.filter((word) => !b.base.includes(word)), ...b.base.filter((word) => !a.base.includes(word))]
  if (different.some((word) => /\d/.test(word) || word.length <= 3 || DISTINCT.has(word))) return false
  return common / (common + different.length) >= MIN_OVERLAP
}
