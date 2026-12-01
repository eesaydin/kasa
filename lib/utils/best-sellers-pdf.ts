import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format } from 'date-fns';
import { brand } from '@/lib/brand';

export interface BestSellerItem {
    productId: string;
    productName: string;
    quantitySold: number;
    totalRevenue: number;
    totalCost: number;
    totalProfit: number;
    totalDiscount: number;
}

/**
 * Convert Turkish characters to English equivalents for PDF compatibility
 */
const turkishToEnglish = (text: string): string => {
    if (!text) return text;
    const charMap: Record<string, string> = {
        'ç': 'c', 'Ç': 'C',
        'ğ': 'g', 'Ğ': 'G',
        'ı': 'i', 'I': 'I',
        'İ': 'I',
        'ö': 'o', 'Ö': 'O',
        'ş': 's', 'Ş': 'S',
        'ü': 'u', 'Ü': 'U',
    };
    return text.replace(/[çÇğĞıİöÖşŞüÜ]/g, (match) => charMap[match] || match);
};

const formatDate = (date: Date): string => format(date, 'dd/MM/yyyy');

const formatNumber = (num: number): string =>
    num.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const formatWholeNumber = (num: number): string =>
    num.toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 0 });

const formatPercent = (num: number): string =>
    `%${num.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function generateBestSellersPDF(
    data: BestSellerItem[],
    startDate: Date,
    endDate: Date
) {
    const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
    });

    let currentPage = 1;
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 15;

    const isSameDay = startDate.toDateString() === endDate.toDateString();
    const dateRangeText = isSameDay
        ? formatDate(startDate)
        : `${formatDate(startDate)} - ${formatDate(endDate)}`;

    const tableFullWidth = pageWidth - (margin * 2);

    // Calculate totals
    const totalQuantity = data.reduce((sum, item) => sum + item.quantitySold, 0);
    const totalRevenue = data.reduce((sum, item) => sum + item.totalRevenue, 0);
    const totalCost = data.reduce((sum, item) => sum + item.totalCost, 0);
    const totalProfit = data.reduce((sum, item) => sum + item.totalProfit, 0);
    const totalDiscount = data.reduce((sum, item) => sum + item.totalDiscount, 0);

    const addPageFooter = (pageNum: number) => {
        doc.setFontSize(8);
        doc.setTextColor(100, 100, 100);
        doc.text(`${pageNum}`, pageWidth / 2, pageHeight - 10, { align: 'center' });
    };

    // Header
    try {
        doc.addImage(brand.logo, 'PNG', pageWidth - margin - 20, 15, 20, 10);
    } catch (error) {
        console.warn('Logo could not be loaded');
    }

    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 0, 0);
    doc.text('EN COK SATAN URUNLER RAPORU', margin, 20);

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(120, 120, 120);
    doc.text(`${dateRangeText} | Olusturma: ${formatDate(new Date())}`, margin, 26);

    // Summary box
    const boxY = 32;
    const boxHeight = 18;
    const boxWidth = tableFullWidth;

    doc.setDrawColor(180, 180, 180);
    doc.setLineWidth(0.3);
    doc.rect(margin, boxY, boxWidth, boxHeight);

    const colWidth = boxWidth / 4;

    doc.setDrawColor(200, 200, 200);
    doc.setLineWidth(0.2);
    for (let i = 1; i < 4; i++) {
        doc.line(margin + colWidth * i, boxY, margin + colWidth * i, boxY + boxHeight);
    }

    const summaryY = boxY + 5;

    // Column 1: Product Count
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(40, 40, 40);
    doc.text('URUN CESIDI', margin + 3, summaryY);
    doc.setFontSize(9);
    doc.text(`${data.length}`, margin + 3, summaryY + 9);

    // Column 2: Total Quantity
    doc.text('TOPLAM ADET', margin + colWidth + 3, summaryY);
    doc.text(`${formatWholeNumber(totalQuantity)}`, margin + colWidth + 3, summaryY + 9);

    // Column 3: Total Revenue
    doc.text('TOPLAM CIRO', margin + colWidth * 2 + 3, summaryY);
    doc.text(`${formatNumber(totalRevenue)} TL`, margin + colWidth * 2 + 3, summaryY + 9);

    // Column 4: Total Profit
    doc.text('TOPLAM KAR', margin + colWidth * 3 + 3, summaryY);
    doc.text(`${formatNumber(totalProfit)} TL`, margin + colWidth * 3 + 3, summaryY + 9);

    let yPosition = boxY + boxHeight + 12;
    addPageFooter(currentPage);

    // Products table
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 0, 0);
    doc.text('URUN LISTESI', margin, yPosition);
    yPosition += 5;

    const tableData = data.map((item, index) => {
        const profitMargin = item.totalRevenue > 0 ? (item.totalProfit / item.totalRevenue) * 100 : 0;
        const markup = item.totalCost > 0 ? (item.totalProfit / item.totalCost) * 100 : 0;

        return [
            (index + 1).toString(),
            turkishToEnglish(item.productName),
            formatWholeNumber(item.quantitySold),
            `${formatNumber(item.totalRevenue)} TL`,
            `${formatNumber(item.totalProfit)} TL`,
            formatPercent(profitMargin),
        ];
    });

    autoTable(doc, {
        startY: yPosition,
        theme: 'plain' as const,
        styles: {
            fontSize: 8,
            cellPadding: 2.5,
            lineColor: [220, 220, 220] as [number, number, number],
            lineWidth: 0.1,
            overflow: 'linebreak' as const,
        },
        headStyles: {
            fillColor: [255, 255, 255] as [number, number, number],
            textColor: [0, 0, 0] as [number, number, number],
            fontStyle: 'bold' as const,
            halign: 'left' as const,
            lineWidth: 0.3,
            lineColor: [0, 0, 0] as [number, number, number],
        },
        bodyStyles: {
            textColor: [50, 50, 50] as [number, number, number],
        },
        columnStyles: {
            0: { cellWidth: 10, halign: 'center' as const },
            1: { cellWidth: 'auto', halign: 'left' as const, minCellWidth: 50 },
            2: { cellWidth: 22, halign: 'right' as const },
            3: { cellWidth: 32, halign: 'right' as const },
            4: { cellWidth: 32, halign: 'right' as const },
            5: { cellWidth: 22, halign: 'right' as const },
        },
        margin: { left: margin, right: margin },
        tableWidth: tableFullWidth,
        head: [['#', 'Urun Adi', 'Adet', 'Ciro', 'Kar', 'Kar Marji']],
        body: tableData,
        didDrawPage: (tableData) => {
            if (tableData.pageNumber > currentPage) {
                currentPage = tableData.pageNumber;
                addPageFooter(currentPage);
            }
        },
    });

    yPosition = (doc as any).lastAutoTable.finalY + 10;

    // Totals summary
    if (yPosition > pageHeight - 50) {
        doc.addPage();
        currentPage++;
        yPosition = 20;
        addPageFooter(currentPage);
    }

    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 0, 0);
    doc.text('OZET', margin, yPosition);
    yPosition += 5;

    const summaryData = [
        ['Toplam Urun Cesidi', data.length.toString()],
        ['Toplam Satis Adedi', formatWholeNumber(totalQuantity)],
        ['Toplam Ciro', `${formatNumber(totalRevenue)} TL`],
        ['Toplam Indirim', `-${formatNumber(totalDiscount)} TL`],
        ['Toplam Maliyet', `${formatNumber(totalCost)} TL`],
        ['Toplam Kar', `${formatNumber(totalProfit)} TL`],
    ];

    autoTable(doc, {
        startY: yPosition,
        theme: 'plain' as const,
        styles: {
            fontSize: 8,
            cellPadding: 2.5,
            lineColor: [220, 220, 220] as [number, number, number],
            lineWidth: 0.1,
        },
        headStyles: {
            fillColor: [255, 255, 255] as [number, number, number],
            textColor: [0, 0, 0] as [number, number, number],
            fontStyle: 'bold' as const,
            halign: 'left' as const,
            lineWidth: 0.3,
            lineColor: [0, 0, 0] as [number, number, number],
        },
        bodyStyles: {
            textColor: [50, 50, 50] as [number, number, number],
        },
        columnStyles: {
            0: { cellWidth: tableFullWidth * 0.65, halign: 'left' as const },
            1: { cellWidth: tableFullWidth * 0.35, halign: 'right' as const },
        },
        margin: { left: margin, right: margin },
        tableWidth: tableFullWidth,
        head: [['Kalem', 'Deger']],
        body: summaryData,
    });

    // Save PDF
    const safeDate = (date: Date) => formatDate(date).replace(/\//g, '-');
    const filename = isSameDay
        ? `En_Cok_Satan_Urunler_${safeDate(startDate)}.pdf`
        : `En_Cok_Satan_Urunler_${safeDate(startDate)}_${safeDate(endDate)}.pdf`;

    doc.save(turkishToEnglish(filename));
}
