import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format } from 'date-fns';
import { brand } from '@/lib/brand';

export interface NetCashFlowData {
    inflows: {
        sales: number;
        customerPayments: number;
        otherIncome: number;
        total: number;
    };
    outflows: {
        supplierPayments: number;
        expenses: number;
        refunds: number;
        total: number;
    };
    netCashFlow: number;
    details: {
        salesCash: number;
        salesCard: number;
        salesInternet: number;
        collectionCash: number;
        collectionCard: number;
        collectionEft: number;
        supplierPaymentCash: number;
        supplierPaymentEft: number;
        supplierPaymentCheck: number;
    };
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

export function generateNetCashFlowPDF(
    data: NetCashFlowData,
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
    doc.text('NET NAKIT AKISI RAPORU', margin, 20);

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

    const col1Width = boxWidth / 3;
    const col2Width = boxWidth / 3;

    doc.setDrawColor(200, 200, 200);
    doc.setLineWidth(0.2);
    doc.line(margin + col1Width, boxY, margin + col1Width, boxY + boxHeight);
    doc.line(margin + col1Width + col2Width, boxY, margin + col1Width + col2Width, boxY + boxHeight);

    const summaryY = boxY + 5;
    const col1 = margin + 3;
    const col2 = margin + col1Width + 3;
    const col3 = margin + col1Width + col2Width + 3;

    // Column 1: Inflows
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(40, 40, 40);
    doc.text('TOPLAM GIRIS', col1, summaryY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(`${formatNumber(data.inflows.total)} TL`, col1, summaryY + 9);

    // Column 2: Outflows
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(40, 40, 40);
    doc.text('TOPLAM CIKIS', col2, summaryY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(`${formatNumber(data.outflows.total)} TL`, col2, summaryY + 9);

    // Column 3: Net
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(40, 40, 40);
    doc.text('NET NAKIT', col3, summaryY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(`${formatNumber(data.netCashFlow)} TL`, col3, summaryY + 9);

    let yPosition = boxY + boxHeight + 12;
    addPageFooter(currentPage);

    // Table config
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
    });

    // Inflows table
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 0, 0);
    doc.text('NAKIT GIRISLERI', margin, yPosition);
    yPosition += 5;

    const inflowsData = [
        ['Satis Gelirleri', `+${formatNumber(data.inflows.sales)} TL`],
        ['   - Nakit Satis', `${formatNumber(data.details.salesCash)} TL`],
        ['   - Kart Satis', `${formatNumber(data.details.salesCard)} TL`],
        ['   - Internet Satis', `${formatNumber(data.details.salesInternet)} TL`],
        ['Tahsilatlar (Borc Tahsilati)', `+${formatNumber(data.inflows.customerPayments)} TL`],
        ['   - Nakit Tahsilat', `${formatNumber(data.details.collectionCash)} TL`],
        ['   - Kart Tahsilat', `${formatNumber(data.details.collectionCard)} TL`],
        ['   - EFT Tahsilat', `${formatNumber(data.details.collectionEft)} TL`],
    ];

    if (data.inflows.otherIncome > 0) {
        inflowsData.push(['Diger Gelirler', `+${formatNumber(data.inflows.otherIncome)} TL`]);
    }

    inflowsData.push(['TOPLAM GIRIS', `${formatNumber(data.inflows.total)} TL`]);

    autoTable(doc, {
        ...getTableConfig(yPosition),
        head: [['Islem Turu', 'Tutar']],
        body: inflowsData,
    });

    yPosition = (doc as any).lastAutoTable.finalY + 10;

    // Outflows table
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 0, 0);
    doc.text('NAKIT CIKISLARI', margin, yPosition);
    yPosition += 5;

    const outflowsData = [
        ['Tedarikci Odemeleri', `-${formatNumber(data.outflows.supplierPayments)} TL`],
        ['   - Nakit Odeme', `${formatNumber(data.details.supplierPaymentCash)} TL`],
        ['   - EFT Odeme', `${formatNumber(data.details.supplierPaymentEft)} TL`],
        ['   - Cek Odeme', `${formatNumber(data.details.supplierPaymentCheck)} TL`],
        ['Isletme Giderleri', `-${formatNumber(data.outflows.expenses)} TL`],
    ];

    if (data.outflows.refunds > 0) {
        outflowsData.push(['Iade Odemeleri', `-${formatNumber(data.outflows.refunds)} TL`]);
    }

    outflowsData.push(['TOPLAM CIKIS', `-${formatNumber(data.outflows.total)} TL`]);

    autoTable(doc, {
        ...getTableConfig(yPosition),
        head: [['Islem Turu', 'Tutar']],
        body: outflowsData,
    });

    yPosition = (doc as any).lastAutoTable.finalY + 10;

    // Net cash table
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 0, 0);
    doc.text('OZET', margin, yPosition);
    yPosition += 5;

    const netData = [
        ['Toplam Giris', `${formatNumber(data.inflows.total)} TL`],
        ['Toplam Cikis', `-${formatNumber(data.outflows.total)} TL`],
        ['NET NAKIT', `${formatNumber(data.netCashFlow)} TL`],
    ];

    autoTable(doc, {
        ...getTableConfig(yPosition),
        head: [['Kalem', 'Tutar']],
        body: netData,
    });

    // Save PDF
    const safeDate = (date: Date) => formatDate(date).replace(/\//g, '-');
    const filename = isSameDay
        ? `Net_Nakit_Akisi_${safeDate(startDate)}.pdf`
        : `Net_Nakit_Akisi_${safeDate(startDate)}_${safeDate(endDate)}.pdf`;

    doc.save(turkishToEnglish(filename));
}
