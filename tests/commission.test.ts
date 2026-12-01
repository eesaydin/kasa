import test from "node:test"
import assert from "node:assert/strict"
import {
  getNetRate,
  getCommissionRate,
  getCommissionPercentage,
  getNetPercentage,
  getChannelLabel,
  convertUnitPriceBetweenChannels,
  calculateNetPrice,
  calculatePlatformPrice,
} from "../lib/utils/commission.ts"
test("Kanal komisyon oranları ve net oranlar doğru tanımlanmıştır", () => {
  // Yemeksepeti: %22 komisyon, %78 net
  assert.equal(getCommissionRate("yemeksepeti"), 0.22)
  assert.equal(getNetRate("yemeksepeti"), 0.78)
  assert.equal(getCommissionPercentage("yemeksepeti"), 22)
  assert.equal(getNetPercentage("yemeksepeti"), 78)

  // Trendyol: %26 komisyon, %74 net
  assert.equal(getCommissionRate("trendyol"), 0.26)
  assert.equal(getNetRate("trendyol"), 0.74)
  assert.equal(getCommissionPercentage("trendyol"), 26)
  assert.equal(getNetPercentage("trendyol"), 74)

  // Getir: %26 komisyon, %74 net
  assert.equal(getCommissionRate("getir"), 0.26)
  assert.equal(getNetRate("getir"), 0.74)
  assert.equal(getCommissionPercentage("getir"), 26)
  assert.equal(getNetPercentage("getir"), 74)

  // Diğer: %26 komisyon, %74 net
  assert.equal(getCommissionRate("other"), 0.26)
  assert.equal(getNetRate("other"), 0.74)
  assert.equal(getCommissionPercentage("other"), 26)
  assert.equal(getNetPercentage("other"), 74)

  // POS (Mağaza): %0 komisyon, %100 net
  assert.equal(getCommissionRate("pos"), 0.0)
  assert.equal(getNetRate("pos"), 1.0)
  assert.equal(getCommissionPercentage("pos"), 0)
  assert.equal(getNetPercentage("pos"), 100)
})

test("Kanal etiketleri doğru döndürülür", () => {
  assert.equal(getChannelLabel("pos"), "Mağaza")
  assert.equal(getChannelLabel("trendyol"), "Trendyol")
  assert.equal(getChannelLabel("getir"), "Getir")
  assert.equal(getChannelLabel("yemeksepeti"), "Yemeksepeti")
  assert.equal(getChannelLabel("other", "Hepsiburada"), "Hepsiburada")
  assert.equal(getChannelLabel("other", ""), "Diğer Platform")
})

test("Kanallar arası birim fiyat dönüşümleri doğru çalışır", () => {
  // Mağaza (100 TL) -> Trendyol (%26 komisyon, net 74 TL)
  assert.equal(convertUnitPriceBetweenChannels(100, "pos", "trendyol"), 74)

  // Mağaza (100 TL) -> Yemeksepeti (%22 komisyon, net 78 TL)
  assert.equal(convertUnitPriceBetweenChannels(100, "pos", "yemeksepeti"), 78)

  // Trendyol (74 TL) -> Yemeksepeti (78 TL)
  assert.equal(convertUnitPriceBetweenChannels(74, "trendyol", "yemeksepeti"), 78)

  // Yemeksepeti (78 TL) -> Trendyol (74 TL)
  assert.equal(convertUnitPriceBetweenChannels(78, "yemeksepeti", "trendyol"), 74)

  // Trendyol (74 TL) -> Mağaza (100 TL)
  assert.equal(convertUnitPriceBetweenChannels(74, "trendyol", "pos"), 100)

  // Yemeksepeti (78 TL) -> Mağaza (100 TL)
  assert.equal(convertUnitPriceBetweenChannels(78, "yemeksepeti", "pos"), 100)

  // Getir (74 TL) -> Trendyol (74 TL) - aynı oran
  assert.equal(convertUnitPriceBetweenChannels(74, "getir", "trendyol"), 74)

  // Aynı kanal değişimi
  assert.equal(convertUnitPriceBetweenChannels(50, "trendyol", "trendyol"), 50)
})

test("Liste ve net fiyat hesaplamaları doğru çalışır", () => {
  // Platform fiyatı 200 TL -> Trendyol net fiyat 148 TL (200 * 0.74)
  assert.equal(calculateNetPrice(200, "trendyol"), 148)

  // Platform fiyatı 200 TL -> Yemeksepeti net fiyat 156 TL (200 * 0.78)
  assert.equal(calculateNetPrice(200, "yemeksepeti"), 156)

  // Net fiyat 148 TL -> Trendyol platform fiyatı 200 TL (148 / 0.74)
  assert.equal(calculatePlatformPrice(148, "trendyol"), 200)

  // Net fiyat 156 TL -> Yemeksepeti platform fiyatı 200 TL (156 / 0.78)
  assert.equal(calculatePlatformPrice(156, "yemeksepeti"), 200)
})
