import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format } from 'date-fns';
import { brand } from '@/lib/brand';

export interface StockValueItem {
    id: string;
    name: string;
    category: string;
    stock: number;
    unit: string;
    averageCost: number;
    salePrice: number;
    totalValue: number;
}

const turkishToEnglish = (text: string): string => {
    if (!text) return text;
    const charMap: Record<string, string> = {
        'ç': 'c', 'Ç': 'C', 'ğ': 'g', 'Ğ': 'G', 'ı': 'i', 'I': 'I',
        'İ': 'I', 'ö': 'o', 'Ö': 'O', 'ş': 's', 'Ş': 'S', 'ü': 'u', 'Ü': 'U',
    };
    return text.replace(/[çÇğĞıİöÖşŞüÜ]/g, (match) => charMap[match] || match);
};

const formatDate = (date: Date): string => format(date, 'dd/MM/yyyy');
const formatNumber = (num: number): string => num.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatWholeNumber = (num: number): string => num.toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
const formatPercent = (num: number): string => `%${num.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function generateStockValuePDF(
    data: StockValueItem[],
    totalValue: number,
    totalRetailValue: number
) {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

    let currentPage = 1;
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 15;
    const tableFullWidth = pageWidth - (margin * 2);

    const totalProfit = totalRetailValue - totalValue;
    const profitMargin = totalRetailValue > 0 ? (totalProfit / totalRetailValue) * 100 : 0;
    const markup = totalValue > 0 ? (totalProfit / totalValue) * 100 : 0;
    const totalStock = data.reduce((sum, item) => sum + item.stock, 0);

    const addPageFooter = (pageNum: number) => {
        doc.setFontSize(8);
        doc.setTextColor(100, 100, 100);
        doc.text(`${pageNum}`, pageWidth / 2, pageHeight - 10, { align: 'center' });
    };

    // HEADER
    try { doc.addImage(brand.logo, 'PNG', pageWidth - margin - 20, 15, 20, 10); } catch (e) { }

    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 0, 0);
    doc.text('STOK DEGER RAPORU', margin, 20);

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(120, 120, 120);
    doc.text(`${formatDate(new Date())} | Olusturma: ${formatDate(new Date())}`, margin, 26);

    // SUMMARY BOX
    const boxY = 32;
    const boxHeight = 18;
    doc.setDrawColor(180, 180, 180);
    doc.setLineWidth(0.3);
    doc.rect(margin, boxY, tableFullWidth, boxHeight);

    const colWidth = tableFullWidth / 4;
    doc.setDrawColor(200, 200, 200);
    doc.setLineWidth(0.2);
    for (let i = 1; i < 4; i++) {
        doc.line(margin + colWidth * i, boxY, margin + colWidth * i, boxY + boxHeight);
    }

    const summaryY = boxY + 5;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(40, 40, 40);

    doc.text('MALIYET DEGERI', margin + 3, summaryY);
    doc.setFontSize(9);
    doc.text(`${formatNumber(totalValue)} TL`, margin + 3, summaryY + 9);

    doc.setFontSize(7.5);
    doc.text('SATIS DEGERI', margin + colWidth + 3, summaryY);
    doc.setFontSize(9);
    doc.text(`${formatNumber(totalRetailValue)} TL`, margin + colWidth + 3, summaryY + 9);

    doc.setFontSize(7.5);
    doc.text('TAHMINI KAR', margin + colWidth * 2 + 3, summaryY);
    doc.setFontSize(9);
    doc.text(`${formatNumber(totalProfit)} TL`, margin + colWidth * 2 + 3, summaryY + 9);

    doc.setFontSize(7.5);
    doc.text('KAR MARJI', margin + colWidth * 3 + 3, summaryY);
    doc.setFontSize(9);
    doc.text(formatPercent(profitMargin), margin + colWidth * 3 + 3, summaryY + 9);

    let yPosition = boxY + boxHeight + 12;
    addPageFooter(currentPage);

    // TABLE
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 0, 0);
    doc.text('STOK DETAYLARI', margin, yPosition);
    yPosition += 5;

    const tableData = data.map((item, index) => {
        const itemProfitMargin = item.salePrice > 0 ? ((item.salePrice - item.averageCost) / item.salePrice) * 100 : 0;
        return [
            (index + 1).toString(),
            turkishToEnglish(item.name),
            `${formatWholeNumber(item.stock)} ${turkishToEnglish(item.unit)}`,
            `${formatNumber(item.averageCost)} TL`,
            `${formatNumber(item.salePrice)} TL`,
            `${formatNumber(item.totalValue)} TL`,
            formatPercent(itemProfitMargin),
        ];
    });

    autoTable(doc, {
        startY: yPosition,
        theme: 'plain',
        styles: { fontSize: 7, cellPadding: 2, lineColor: [220, 220, 220], lineWidth: 0.1 },
        headStyles: { fillColor: [255, 255, 255], textColor: [0, 0, 0], fontStyle: 'bold', lineWidth: 0.3, lineColor: [0, 0, 0] },
        bodyStyles: { textColor: [50, 50, 50] },
        columnStyles: {
            0: { cellWidth: 8, halign: 'center' },
            1: { cellWidth: 'auto', minCellWidth: 35 },
            2: { cellWidth: 22 },
            3: { cellWidth: 25, halign: 'right' },
            4: { cellWidth: 25, halign: 'right' },
            5: { cellWidth: 28, halign: 'right' },
            6: { cellWidth: 20, halign: 'right' },
        },
        margin: { left: margin, right: margin },
        tableWidth: tableFullWidth,
        head: [['#', 'Urun Adi', 'Stok', 'Maliyet', 'Satis', 'Deger', 'Marj']],
        body: tableData,
        didDrawPage: (d) => { if (d.pageNumber > currentPage) { currentPage = d.pageNumber; addPageFooter(currentPage); } },
    });

    yPosition = (doc as any).lastAutoTable.finalY + 10;

    // SUMMARY TABLE
    if (yPosition > pageHeight - 60) { doc.addPage(); currentPage++; yPosition = 20; addPageFooter(currentPage); }

    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text('OZET', margin, yPosition);
    yPosition += 5;

    autoTable(doc, {
        startY: yPosition,
        theme: 'plain',
        styles: { fontSize: 8, cellPadding: 2.5, lineColor: [220, 220, 220], lineWidth: 0.1 },
        headStyles: { fillColor: [255, 255, 255], textColor: [0, 0, 0], fontStyle: 'bold', lineWidth: 0.3, lineColor: [0, 0, 0] },
        columnStyles: { 0: { cellWidth: tableFullWidth * 0.65 }, 1: { cellWidth: tableFullWidth * 0.35, halign: 'right' } },
        margin: { left: margin, right: margin },
        tableWidth: tableFullWidth,
        head: [['Kalem', 'Deger']],
        body: [
            ['Toplam Urun Cesidi', data.length.toString()],
            ['Toplam Stok Adedi', formatWholeNumber(totalStock)],
            ['Toplam Maliyet Degeri', `${formatNumber(totalValue)} TL`],
            ['Toplam Satis Degeri', `${formatNumber(totalRetailValue)} TL`],
            ['Tahmini Kar', `${formatNumber(totalProfit)} TL`],
            ['Ortalama Kar Marji', formatPercent(profitMargin)],
            ['Ortalama Markup/ROI', formatPercent(markup)],
        ],
    });

    doc.save(turkishToEnglish(`Stok_Deger_Raporu_${formatDate(new Date()).replace(/\//g, '-')}.pdf`));
}
