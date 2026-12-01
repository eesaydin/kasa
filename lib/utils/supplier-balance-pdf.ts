import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format } from 'date-fns';
import { brand } from '@/lib/brand';

export interface SupplierBalanceItem {
    id: string;
    name: string;
    phone: string;
    email?: string;
    totalBalance: number;
}

export interface SupplierPaymentItem {
    id: string;
    supplierName: string;
    amount: number;
    paymentMethod: 'cash' | 'eft' | 'check';
    description?: string;
    timestamp: Date;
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

export function generateSupplierBalancePDF(data: SupplierBalanceItem[]) {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

    let currentPage = 1;
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 15;
    const tableFullWidth = pageWidth - (margin * 2);

    const totalBalance = data.reduce((sum, s) => sum + s.totalBalance, 0);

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
    doc.text('TEDARIKCI BAKIYE RAPORU', margin, 20);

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

    const colWidth = tableFullWidth / 3;
    doc.setDrawColor(200, 200, 200);
    doc.setLineWidth(0.2);
    doc.line(margin + colWidth, boxY, margin + colWidth, boxY + boxHeight);
    doc.line(margin + colWidth * 2, boxY, margin + colWidth * 2, boxY + boxHeight);

    const summaryY = boxY + 5;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(40, 40, 40);
    doc.text('TEDARIKCI SAYISI', margin + 3, summaryY);
    doc.setFontSize(9);
    doc.text(`${data.length}`, margin + 3, summaryY + 9);

    doc.text('TOPLAM BORC', margin + colWidth + 3, summaryY);
    doc.text(`${formatNumber(totalBalance)} TL`, margin + colWidth + 3, summaryY + 9);

    doc.text('ORTALAMA BORC', margin + colWidth * 2 + 3, summaryY);
    doc.text(`${formatNumber(data.length > 0 ? totalBalance / data.length : 0)} TL`, margin + colWidth * 2 + 3, summaryY + 9);

    let yPosition = boxY + boxHeight + 12;
    addPageFooter(currentPage);

    // TABLE
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 0, 0);
    doc.text('TEDARIKCI LISTESI', margin, yPosition);
    yPosition += 5;

    const tableData = data.map((supplier, index) => [
        (index + 1).toString(),
        turkishToEnglish(supplier.name),
        supplier.phone || '-',
        `${formatNumber(supplier.totalBalance)} TL`,
    ]);

    autoTable(doc, {
        startY: yPosition,
        theme: 'plain',
        styles: { fontSize: 8, cellPadding: 2.5, lineColor: [220, 220, 220], lineWidth: 0.1 },
        headStyles: { fillColor: [255, 255, 255], textColor: [0, 0, 0], fontStyle: 'bold', lineWidth: 0.3, lineColor: [0, 0, 0] },
        bodyStyles: { textColor: [50, 50, 50] },
        columnStyles: {
            0: { cellWidth: 10, halign: 'center' },
            1: { cellWidth: 'auto', minCellWidth: 50 },
            2: { cellWidth: 35 },
            3: { cellWidth: 40, halign: 'right' },
        },
        margin: { left: margin, right: margin },
        tableWidth: tableFullWidth,
        head: [['#', 'Tedarikci Adi', 'Telefon', 'Borc Bakiyesi']],
        body: tableData,
        didDrawPage: (d) => { if (d.pageNumber > currentPage) { currentPage = d.pageNumber; addPageFooter(currentPage); } },
    });

    yPosition = (doc as any).lastAutoTable.finalY + 10;

    // SUMMARY
    if (yPosition > pageHeight - 50) { doc.addPage(); currentPage++; yPosition = 20; addPageFooter(currentPage); }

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
            ['Toplam Tedarikci Sayisi', data.length.toString()],
            ['Toplam Borc', `${formatNumber(totalBalance)} TL`],
        ],
    });

    doc.save(turkishToEnglish(`Tedarikci_Bakiye_Raporu_${formatDate(new Date()).replace(/\//g, '-')}.pdf`));
}

export function generateSupplierPaymentsPDF(data: SupplierPaymentItem[], startDate: Date, endDate: Date) {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

    let currentPage = 1;
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 15;
    const tableFullWidth = pageWidth - (margin * 2);

    const totalPayments = data.reduce((sum, p) => sum + p.amount, 0);
    const isSameDay = startDate.toDateString() === endDate.toDateString();
    const dateRangeText = isSameDay ? formatDate(startDate) : `${formatDate(startDate)} - ${formatDate(endDate)}`;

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
    doc.text('TEDARIKCI ODEME RAPORU', margin, 20);

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(120, 120, 120);
    doc.text(`${dateRangeText} | Olusturma: ${formatDate(new Date())}`, margin, 26);

    // SUMMARY BOX
    const boxY = 32;
    const boxHeight = 18;
    doc.setDrawColor(180, 180, 180);
    doc.setLineWidth(0.3);
    doc.rect(margin, boxY, tableFullWidth, boxHeight);

    const colWidth = tableFullWidth / 3;
    doc.setDrawColor(200, 200, 200);
    doc.setLineWidth(0.2);
    doc.line(margin + colWidth, boxY, margin + colWidth, boxY + boxHeight);
    doc.line(margin + colWidth * 2, boxY, margin + colWidth * 2, boxY + boxHeight);

    const summaryY = boxY + 5;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(40, 40, 40);
    doc.text('ISLEM SAYISI', margin + 3, summaryY);
    doc.setFontSize(9);
    doc.text(`${data.length}`, margin + 3, summaryY + 9);

    doc.text('TOPLAM ODEME', margin + colWidth + 3, summaryY);
    doc.text(`${formatNumber(totalPayments)} TL`, margin + colWidth + 3, summaryY + 9);

    doc.text('ORTALAMA ODEME', margin + colWidth * 2 + 3, summaryY);
    doc.text(`${formatNumber(data.length > 0 ? totalPayments / data.length : 0)} TL`, margin + colWidth * 2 + 3, summaryY + 9);

    let yPosition = boxY + boxHeight + 12;
    addPageFooter(currentPage);

    // TABLE
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 0, 0);
    doc.text('ODEME LISTESI', margin, yPosition);
    yPosition += 5;

    const methodMap: Record<string, string> = { cash: 'Nakit', eft: 'EFT/Havale', check: 'Cek' };

    const tableData = data.map((payment, index) => [
        (index + 1).toString(),
        formatDate(payment.timestamp),
        turkishToEnglish(payment.supplierName),
        methodMap[payment.paymentMethod] || payment.paymentMethod,
        `${formatNumber(payment.amount)} TL`,
    ]);

    autoTable(doc, {
        startY: yPosition,
        theme: 'plain',
        styles: { fontSize: 8, cellPadding: 2.5, lineColor: [220, 220, 220], lineWidth: 0.1 },
        headStyles: { fillColor: [255, 255, 255], textColor: [0, 0, 0], fontStyle: 'bold', lineWidth: 0.3, lineColor: [0, 0, 0] },
        bodyStyles: { textColor: [50, 50, 50] },
        columnStyles: {
            0: { cellWidth: 10, halign: 'center' },
            1: { cellWidth: 25 },
            2: { cellWidth: 'auto', minCellWidth: 40 },
            3: { cellWidth: 25 },
            4: { cellWidth: 35, halign: 'right' },
        },
        margin: { left: margin, right: margin },
        tableWidth: tableFullWidth,
        head: [['#', 'Tarih', 'Tedarikci', 'Yontem', 'Tutar']],
        body: tableData,
        didDrawPage: (d) => { if (d.pageNumber > currentPage) { currentPage = d.pageNumber; addPageFooter(currentPage); } },
    });

    const safeDate = (date: Date) => formatDate(date).replace(/\//g, '-');
    const filename = isSameDay
        ? `Tedarikci_Odeme_Raporu_${safeDate(startDate)}.pdf`
        : `Tedarikci_Odeme_Raporu_${safeDate(startDate)}_${safeDate(endDate)}.pdf`;

    doc.save(turkishToEnglish(filename));
}
