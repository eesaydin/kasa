import test from "node:test"
import assert from "node:assert/strict"
import { createProductSuggester } from "../lib/search/suggest.ts"

const names: Array<[string, string | null]> = [
  ["Ahmet Mehmet", null],
  ["Pro Plan Sterilised Somonlu Kedi Maması 1,5 kg", "7613036508100"],
  ["Pro Plan Sterilised Somonlu Kedi Maması 3 kg", "7613036508131"],
  ["Pro Plan Kuzulu Köpek Maması 3 kg", "7613036508200"],
  ["Royal Canin Kitten 2 kg", "3182550702423"],
  ["Royal Canin Sterilised 37 2 kg", "3182550737555"],
  ["Ever Clean Kedi Kumu 10 L", "5060412216000"],
  ["Kedi Kumu Marsilya Sabunlu 10 L", "8690000000017"],
  ["Kedi Tasması Kırmızı", null],
  ["Me-O Ton Balıklı Kedi Maması", "8850477001000"],
]
const products = names.map(([name, barcode], index) => ({ id: `p${index}`, name, barcode }))
const suggest = createProductSuggester(products)
const top = (name: string, barcode?: string) => suggest(name, barcode)[0]?.product.name

test("Platform adının başındaki fazladan kelime eşleşmeyi bozmaz", () => {
  assert.equal(top("Ali Ahmet Mehmet"), "Ahmet Mehmet")
  assert.equal(top("Purina Pro Plan Sterilised Somonlu Yetişkin Kedi Maması 3 Kg"), "Pro Plan Sterilised Somonlu Kedi Maması 3 kg")
  assert.equal(top("Süper Fırsat Ever Clean Topaklanan Kedi Kumu 10 Lt"), "Ever Clean Kedi Kumu 10 L")
})

test("Barkodu tutan ürün, adı hiç benzemese de ilk sıradadır", () => {
  const [first, second] = suggest("Royal Canin Kitten 2 kg", "8690000000017")
  assert.equal(first.product.name, "Kedi Kumu Marsilya Sabunlu 10 L")
  assert.equal(first.matchKind, "barcode")
  assert.equal(second.product.name, "Royal Canin Kitten 2 kg")
})

test("Baştaki sıfırla uzatılmış barkod da eşleşir", () => {
  assert.equal(suggest("Bilinmeyen", "08690000000017")[0].matchKind, "barcode")
})

test("Farklı yazılan aynı gramaj doğru boyu öne alır", () => {
  assert.equal(top("Pro Plan Sterilised Somonlu Kedi Maması 1500 gr"), "Pro Plan Sterilised Somonlu Kedi Maması 1,5 kg")
  assert.equal(top("Pro Plan Sterilised Somonlu Kedi Maması 3000g"), "Pro Plan Sterilised Somonlu Kedi Maması 3 kg")
})

test("Türkçe harf, ek ve küçük yazım farkları eşleşmeyi bozmaz", () => {
  assert.equal(top("ROYAL CANİN KITEN"), "Royal Canin Kitten 2 kg")
  assert.equal(top("marsilya sabunu kum"), "Kedi Kumu Marsilya Sabunlu 10 L")
})

test("Harf harf yazarken sonuçlar boşalmaz ve doğru ürüne yaklaşır", () => {
  const typed = "ali ahmet mehmet"
  for (let length = 6; length <= typed.length; length += 1) {
    assert.equal(top(typed.slice(0, length)), "Ahmet Mehmet", typed.slice(0, length))
  }
})

test("Barkodun bir kısmı yazılarak da aranabilir", () => {
  assert.equal(top("3182550737555"), "Royal Canin Sterilised 37 2 kg")
  assert.equal(top("73755"), "Royal Canin Sterilised 37 2 kg")
})

test("Hiç ortak kelimesi olmayan ürün önerilmez", () => {
  assert.deepEqual(suggest("Bambaşka Bisiklet"), [])
})

test("Aynı ürünün başka boyu, aynı gramajdaki farklı üründen önce gelir", () => {
  assert.deepEqual(
    suggest("Purina Pro Plan Sterilised Somonlu Yetişkin Kedi Maması 3000 Gr").slice(0, 3).map(({ product }) => product.name),
    ["Pro Plan Sterilised Somonlu Kedi Maması 3 kg", "Pro Plan Sterilised Somonlu Kedi Maması 1,5 kg", "Pro Plan Kuzulu Köpek Maması 3 kg"]
  )
})
