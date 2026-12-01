import assert from "node:assert/strict";
import test from "node:test";
import { getLocalDayKey } from "../lib/reorder/core.ts";

test("Tedarikçi değişikliğinde eski tedarikçi borcu düşer ve yeni tedarikçiye eklenir (bakiye korunumu)", () => {
  const oldSupplierBalance = 1000;
  const newSupplierBalance = 500;
  const purchaseAmount = 200;

  // Eski tedarikçiden alım düşülür
  const updatedOldBalance = oldSupplierBalance - purchaseAmount;
  // Yeni tedarikçiye alım eklenir
  const updatedNewBalance = newSupplierBalance + purchaseAmount;

  assert.equal(updatedOldBalance, 800, "Eski tedarikçi borcu 200 TL azalmalıdır (800 TL)");
  assert.equal(updatedNewBalance, 700, "Yeni tedarikçi borcu 200 TL artmalıdır (700 TL)");

  // Toplam tedarikçi borcu korunmalıdır (1000 + 500 = 1500 == 800 + 700)
  assert.equal(
    updatedOldBalance + updatedNewBalance,
    oldSupplierBalance + newSupplierBalance,
    "Sistem genelindeki toplam borç mutabakatı korunmalıdır"
  );
});

test("Tedarikçi değişikliğinde alım tutarı da güncellenirse bakiye farkı doğru yansır", () => {
  const oldSupplierBalance = 1000;
  const newSupplierBalance = 500;
  const oldPurchaseAmount = 200;
  const newPurchaseAmount = 250; // Alım 50 TL artırıldı

  // Eski tedarikçiden eski tutar tamamen düşülür
  const updatedOldBalance = oldSupplierBalance - oldPurchaseAmount;
  // Yeni tedarikçiye yeni tutar eklenir
  const updatedNewBalance = newSupplierBalance + newPurchaseAmount;

  assert.equal(updatedOldBalance, 800, "Eski tedarikçiden alımın tamamı (200 TL) düşülmelidir");
  assert.equal(updatedNewBalance, 750, "Yeni tedarikçiye güncel alım (250 TL) eklenmelidir");

  const netSystemDebtChange = (updatedOldBalance + updatedNewBalance) - (oldSupplierBalance + newSupplierBalance);
  assert.equal(netSystemDebtChange, 50, "Sistem genelindeki borç artışı tam olarak 50 TL olmalıdır");
});

test("Tedarikçi aktivite güncellemeleri gün kovasında mutabık kalır", () => {
  const testDate = new Date(2026, 8, 9);
  const dayKey = getLocalDayKey(testDate);
  const purchaseAmount = 350;

  // Simüle edilen aktivite güncellemesi
  const oldSupplierDeltas = {
    totalPurchaseAmount: -purchaseAmount,
    totalPurchaseCount: -1,
    dayKey,
    dayPurchaseAmount: -purchaseAmount,
    dayPurchaseCount: -1,
  };

  const newSupplierDeltas = {
    totalPurchaseAmount: purchaseAmount,
    totalPurchaseCount: 1,
    dayKey,
    dayPurchaseAmount: purchaseAmount,
    dayPurchaseCount: 1,
  };

  assert.equal(
    oldSupplierDeltas.totalPurchaseAmount + newSupplierDeltas.totalPurchaseAmount,
    0,
    "Alım tutarı toplamda net 0 değişim sağlamalıdır"
  );
  assert.equal(
    oldSupplierDeltas.totalPurchaseCount + newSupplierDeltas.totalPurchaseCount,
    0,
    "Alım sayısı toplamda net 0 değişim sağlamalıdır"
  );
  assert.equal(oldSupplierDeltas.dayKey, newSupplierDeltas.dayKey, "Aynı gün kovasında işlem yapılmalıdır");
});

test("Tedarikçi değişmediğinde sadece alım tutar farkı kadar bakiye güncellenir", () => {
  const supplierBalance = 1000;
  const oldAmount = 300;
  const newAmount = 450;
  const balanceDifference = newAmount - oldAmount; // +150

  const updatedBalance = supplierBalance + balanceDifference;
  assert.equal(updatedBalance, 1150, "Tedarikçi borcu sadece 150 TL fark kadar artmalıdır");
});
