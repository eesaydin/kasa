import type { ReorderSuggestion } from "@/lib/reorder/core";

export interface ReorderExportRow extends ReorderSuggestion {
  orderQuantity: number;
}

const safeName = (value: string) => value.toLocaleLowerCase("tr-TR").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
const pdfText = (value: string) => value.replace(/[çÇğĞıİöÖşŞüÜ]/g, (char) => ({
  ç: "c", Ç: "C", ğ: "g", Ğ: "G", ı: "i", İ: "I", ö: "o", Ö: "O", ş: "s", Ş: "S", ü: "u", Ü: "U",
}[char] || char));

export function buildWhatsAppOrderText(supplierName: string, rows: ReorderExportRow[]) {
  const lines = [
    `Merhaba, ${supplierName} icin siparis listemiz:`,
    "",
    ...rows.map((row, index) => `${index + 1}. ${row.productName} — ${row.orderQuantity.toLocaleString("tr-TR")} ${row.unit}`),
    "",
    `Toplam ${rows.length} kalem. Teyit edebilir misiniz?`,
  ];
  return lines.join("\n");
}

export async function exportReorderExcel(supplierName: string, rows: ReorderExportRow[]) {
  const XLSX = await import("xlsx");
  const data = rows.map((row) => ({
    "Ürün": row.productName,
    "Kategori": row.category,
    "Sipariş Miktarı": row.orderQuantity,
    "Birim": row.unit,
    "Mevcut Stok": row.currentStock,
    "30 Gün Satış": row.q30,
    "60 Gün Satış": row.q60,
    "90 Gün Satış": row.q90,
    "Güven": row.confidence === "high" ? "Yüksek" : row.confidence === "medium" ? "Orta" : "Düşük",
    "Son Alım Tarihi": row.lastPurchaseAt ? row.lastPurchaseAt.toLocaleDateString("tr-TR") : "",
    "Son Tedarikçi ID": row.lastSupplierId || "",
    "Son Birim Maliyet": row.lastUnitCost,
    "Tahmini Tutar": row.orderQuantity * row.lastUnitCost,
    "Gerekçe": row.reasons.join(", "),
  }));
  const sheet = XLSX.utils.json_to_sheet(data);
  sheet["!cols"] = [
    { wch: 36 }, { wch: 18 }, { wch: 16 }, { wch: 10 }, { wch: 14 },
    { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 12 },
    { wch: 16 }, { wch: 22 }, { wch: 18 }, { wch: 18 }, { wch: 42 },
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Sipariş");
  XLSX.writeFile(workbook, `${safeName(supplierName)}-akilli-siparis.xlsx`);
}

export async function exportReorderPdf(supplierName: string, rows: ReorderExportRow[]) {
  const [{ jsPDF }, autoTableModule] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const autoTable = autoTableModule.default;
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  doc.setFontSize(16);
  doc.text(pdfText(`${supplierName} - Akilli Siparis Listesi`), 14, 16);
  doc.setFontSize(9);
  doc.text(new Date().toLocaleString("tr-TR"), 14, 22);
  autoTable(doc, {
    startY: 27,
    head: [["Urun", "Miktar", "Stok", "30 / 60 / 90", "Guven", "Birim Maliyet", "Tahmini Tutar", "Gerekce"]],
    body: rows.map((row) => [
      pdfText(row.productName),
      `${row.orderQuantity.toLocaleString("tr-TR")} ${row.unit}`,
      row.currentStock.toLocaleString("tr-TR"),
      `${row.q30.toLocaleString("tr-TR")} / ${row.q60.toLocaleString("tr-TR")} / ${row.q90.toLocaleString("tr-TR")}`,
      row.confidence === "high" ? "Yuksek" : row.confidence === "medium" ? "Orta" : "Dusuk",
      `${row.lastUnitCost.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} TL`,
      `${(row.orderQuantity * row.lastUnitCost).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} TL`,
      pdfText(row.reasons.join(", ")),
    ]),
    styles: { fontSize: 7 },
    headStyles: { fillColor: [24, 24, 27] },
  });
  doc.save(`${safeName(supplierName)}-akilli-siparis.pdf`);
}
