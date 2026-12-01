import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format } from 'date-fns';
import { brand } from '@/lib/brand';

export interface FinancialPDFExportOptions {
    salesPerformance: boolean;
    costsAndExpenses: boolean;
    cashFlow: boolean;
    profitability: boolean;
    calculationDetail: boolean;
}

export interface FinancialReportData {
    sales: {
        cash: number;
        card: number;
        credit: number;
        internet: number;
        trendyol: number;
        getir: number;
        yemeksepeti: number;
        total: number;
    };
    transactionCount: number;
    averageBasket: number;
    dailyAverage: number;
    averageDailyProfitMargin: number;
    averageDailyMarkup: number;
    totalDiscount: number;
    totalCost: number;
    totalExpenses: number;
    totalRefunds: number;
    totalRefundCost: number;
    cashRefunds: number;
    cashFlow: number;
    netCash: number;
    grossProfit: number;
    netProfit: number;
    profitMargin: number;
    markup: number;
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

/**
 * Helper to format date
 */
const formatDate = (date: Date): string => {
    return format(date, 'dd/MM/yyyy');
};

/**
 * Format number with thousands separator (1.234,56)
 */
const formatNumber = (num: number): string => {
    return num.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

/**
 * Format percentage
 */
const formatPercent = (num: number): string => {
    return `%${num.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

export function generateFinancialReportPDF(
    data: FinancialReportData,
    startDate: Date,
    endDate: Date,
    options?: FinancialPDFExportOptions
) {
    const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
    });

    // Default options: include all sections
    const exportOptions: FinancialPDFExportOptions = options || {
        salesPerformance: true,
        costsAndExpenses: true,
        cashFlow: true,
        profitability: true,
        calculationDetail: true,
    };

    let currentPage = 1;
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 15;

    const isSameDay = startDate.toDateString() === endDate.toDateString();
    const dateRangeText = isSameDay
        ? formatDate(startDate)
        : `${formatDate(startDate)} - ${formatDate(endDate)}`;

    // Helper function to add page footer
    const addPageFooter = (pageNum: number) => {
        doc.setFontSize(8);
        doc.setTextColor(100, 100, 100);
        doc.text(`${pageNum}`, pageWidth / 2, pageHeight - 10, { align: 'center' });
    };

    // Header

    // Add logo (top right corner)
    try {
        const logoPath = brand.logo;
        doc.addImage(logoPath, 'PNG', pageWidth - margin - 20, 15, 20, 10);
    } catch (error) {
        console.warn('Logo could not be loaded');
    }

    // Header title
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 0, 0);
    const title = isSameDay ? 'GUNLUK FINANSAL RAPOR' : 'FINANSAL DONEM RAPORU';
    doc.text(title, margin, 20);

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(120, 120, 120);
    doc.text(`${dateRangeText} | Olusturma: ${formatDate(new Date())}`, margin, 26);

    // Summary box

    const boxY = 32;
    const boxHeight = 18;
    const boxWidth = pageWidth - (margin * 2);

    // Draw box with simple border
    doc.setDrawColor(180, 180, 180);
    doc.setLineWidth(0.3);
    doc.rect(margin, boxY, boxWidth, boxHeight);

    // Vertical separators for 3 columns
    const col1Width = boxWidth / 3;
    const col2Width = boxWidth / 3;

    doc.setDrawColor(200, 200, 200);
    doc.setLineWidth(0.2);
    doc.line(margin + col1Width, boxY, margin + col1Width, boxY + boxHeight);
    doc.line(margin + col1Width + col2Width, boxY, margin + col1Width + col2Width, boxY + boxHeight);

    // Summary content in 3 columns
    const summaryY = boxY + 5;
    const col1 = margin + 3;
    const col2 = margin + col1Width + 3;
    const col3 = margin + col1Width + col2Width + 3;

    // Column 1: Revenue
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(40, 40, 40);
    doc.text('CIRO', col1, summaryY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(80, 80, 80);
    doc.text('Toplam:', col1, summaryY + 5);
    doc.setFont('helvetica', 'bold');
    doc.text(`${formatNumber(data.sales.total)} TL`, col1 + 18, summaryY + 5);

    doc.setFont('helvetica', 'normal');
    doc.text('Islem Adedi:', col1, summaryY + 9);
    doc.setFont('helvetica', 'bold');
    doc.text(`${data.transactionCount}`, col1 + 18, summaryY + 9);

    // Column 2: Profit
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(40, 40, 40);
    doc.text('KARLILIK', col2, summaryY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(80, 80, 80);
    doc.text('Net Kar:', col2, summaryY + 5);
    doc.setFont('helvetica', 'bold');
    doc.text(`${formatNumber(data.netProfit)} TL`, col2 + 18, summaryY + 5);

    doc.setFont('helvetica', 'normal');
    doc.text('Kar Marji:', col2, summaryY + 9);
    doc.setFont('helvetica', 'bold');
    doc.text(formatPercent(data.profitMargin), col2 + 18, summaryY + 9);

    // Column 3: Cash
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(40, 40, 40);
    doc.text('KASA', col3, summaryY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(80, 80, 80);
    doc.text('Net Kasa:', col3, summaryY + 5);
    doc.setFont('helvetica', 'bold');
    doc.text(`${formatNumber(data.netCash)} TL`, col3 + 18, summaryY + 5);

    doc.setFont('helvetica', 'normal');
    doc.text('Ort. Sepet:', col3, summaryY + 9);
    doc.setFont('helvetica', 'bold');
    doc.text(`${formatNumber(data.averageBasket)} TL`, col3 + 18, summaryY + 9);

    let yPosition = boxY + boxHeight + 12;
    addPageFooter(currentPage);

    // Data tables

    // Full table width (same as summary box)
    const tableFullWidth = pageWidth - (margin * 2);

    // Common table styles (matching supplier-detail-pdf.ts exactly)
    const getTableConfig = (startY: number) => ({
        startY,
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
            0: { cellWidth: tableFullWidth * 0.65, halign: 'left' as const },
            1: { cellWidth: tableFullWidth * 0.35, halign: 'right' as const },
        },
        margin: { left: margin, right: margin },
        tableWidth: tableFullWidth,
        didDrawPage: () => {
            if ((doc as any).lastAutoTable?.pageNumber > currentPage) {
                currentPage = (doc as any).lastAutoTable.pageNumber;
                addPageFooter(currentPage);
            }
        },
    });

    // SALES PERFORMANCE TABLE
    if (exportOptions.salesPerformance) {
        doc.setFontSize(11);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0, 0, 0);
        doc.text('SATIS PERFORMANSI', margin, yPosition);
        yPosition += 5;

        const salesData = [
            ['Toplam Ciro', `${formatNumber(data.sales.total)} TL`],
            ['Toplam Indirim', `-${formatNumber(data.totalDiscount)} TL`],
            ['Nakit Satis', `${formatNumber(data.sales.cash)} TL`],
            ['Kart Satis', `${formatNumber(data.sales.card)} TL`],
            ['Internet Satis', `${formatNumber(data.sales.internet || 0)} TL`],
        ];

        if (data.sales.trendyol > 0) {
            salesData.push(['   > Trendyol', `${formatNumber(data.sales.trendyol)} TL`]);
        }
        if (data.sales.getir > 0) {
            salesData.push(['   > Getir', `${formatNumber(data.sales.getir)} TL`]);
        }
        if (data.sales.yemeksepeti > 0) {
            salesData.push(['   > Yemeksepeti', `${formatNumber(data.sales.yemeksepeti)} TL`]);
        }

        salesData.push(
            ['Kredili Satis', `${formatNumber(data.sales.credit)} TL`],
            ['Islem Adedi', data.transactionCount.toString()],
            ['Ortalama Sepet', `${formatNumber(data.averageBasket)} TL`]
        );

        if (!isSameDay) {
            salesData.push(['Gunluk Ortalama', `${formatNumber(data.dailyAverage)} TL`]);
            salesData.push(['Gunluk Ort. Kar Marji', formatPercent(data.averageDailyProfitMargin)]);
            salesData.push(['Gunluk Ort. Markup', formatPercent(data.averageDailyMarkup)]);
        }

        autoTable(doc, {
            ...getTableConfig(yPosition),
            head: [['Kalem', 'Deger']],
            body: salesData,
        });

        yPosition = (doc as any).lastAutoTable.finalY + 10;
    }

    // COSTS & EXPENSES TABLE
    if (exportOptions.costsAndExpenses) {
        if (yPosition > pageHeight - 60) {
            doc.addPage();
            currentPage++;
            yPosition = 20;
            addPageFooter(currentPage);
        }

        doc.setFontSize(11);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0, 0, 0);
        doc.text('MALIYETLER & GIDERLER', margin, yPosition);
        yPosition += 5;

        const costsData = [
            ['Satilan Mallarin Maliyeti (SMM)', `${formatNumber(data.totalCost)} TL`],
            ['Iadeler (Tutar)', `${formatNumber(data.totalRefunds)} TL`],
            ['Iade Maliyeti', `${formatNumber(data.totalRefundCost)} TL`],
        ];

        autoTable(doc, {
            ...getTableConfig(yPosition),
            head: [['Kalem', 'Deger']],
            body: costsData,
        });

        yPosition = (doc as any).lastAutoTable.finalY + 10;
    }

    // CASH FLOW TABLE
    if (exportOptions.cashFlow) {
        if (yPosition > pageHeight - 60) {
            doc.addPage();
            currentPage++;
            yPosition = 20;
            addPageFooter(currentPage);
        }

        doc.setFontSize(11);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0, 0, 0);
        doc.text('KASA AKISI', margin, yPosition);
        yPosition += 5;

        const cashFlowData = [
            ['Kasa Giris (Nakit + Kart)', `${formatNumber(data.cashFlow)} TL`],
            ['Kasa Cikis (Iadeler)', `${formatNumber(data.cashRefunds)} TL`],
            ['Net Kasa Durumu', `${formatNumber(data.netCash)} TL`],
        ];

        autoTable(doc, {
            ...getTableConfig(yPosition),
            head: [['Kalem', 'Deger']],
            body: cashFlowData,
        });

        // Note
        yPosition = (doc as any).lastAutoTable.finalY + 3;
        doc.setFontSize(7);
        doc.setFont('helvetica', 'italic');
        doc.setTextColor(100, 100, 100);
        doc.text('* Kredili satislar kasaya dahil degildir', margin, yPosition);

        yPosition += 10;
    }

    // PROFITABILITY TABLE
    if (exportOptions.profitability) {
        if (yPosition > pageHeight - 60) {
            doc.addPage();
            currentPage++;
            yPosition = 20;
            addPageFooter(currentPage);
        }

        doc.setFontSize(11);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0, 0, 0);
        doc.text('KARLILIK', margin, yPosition);
        yPosition += 5;

        const profitData = [
            ['Brut Kar (Ciro - Maliyet)', `${formatNumber(data.grossProfit)} TL`],
            ['Net Kar', `${formatNumber(data.netProfit)} TL`],
            ['Kar Marji (Net Kar / Ciro)', formatPercent(data.profitMargin)],
            ['ROI / Markup (Net Kar / Maliyet)', formatPercent(data.markup)],
        ];

        autoTable(doc, {
            ...getTableConfig(yPosition),
            head: [['Kalem', 'Deger']],
            body: profitData,
        });

        yPosition = (doc as any).lastAutoTable.finalY + 10;
    }

    // CALCULATION DETAIL TABLE
    if (exportOptions.calculationDetail) {
        if (yPosition > pageHeight - 80) {
            doc.addPage();
            currentPage++;
            yPosition = 20;
            addPageFooter(currentPage);
        }

        doc.setFontSize(11);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0, 0, 0);
        doc.text('NET KAR HESAPLAMA DETAYI', margin, yPosition);
        yPosition += 5;

        const calcData = [
            ['Toplam Ciro', `${formatNumber(data.sales.total)} TL`],
            ['- Satilan Mallarin Maliyeti', `${formatNumber(data.totalCost)} TL`],
            ['= Brut Kar', `${formatNumber(data.grossProfit)} TL`],
            ['- Iadeler', `${formatNumber(data.totalRefunds)} TL`],
            ['+ Iade Maliyeti', `${formatNumber(data.totalRefundCost)} TL`],
            ['= Net Kar', `${formatNumber(data.netProfit)} TL`],
        ];

        autoTable(doc, {
            ...getTableConfig(yPosition),
            head: [['Hesaplama Adimi', 'Tutar']],
            body: calcData,
        });
    }

    // Save PDF
    const safeDate = (date: Date) => formatDate(date).replace(/\//g, '-');
    const filename = isSameDay
        ? `Gunluk_Finansal_Rapor_${safeDate(startDate)}.pdf`
        : `Finansal_Rapor_${safeDate(startDate)}_${safeDate(endDate)}.pdf`;

    doc.save(turkishToEnglish(filename));
}
