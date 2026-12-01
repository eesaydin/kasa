import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Supplier, Purchase, SupplierPayment, Product } from '@/types';
import { format } from 'date-fns';

import { SupplierStats } from './supplier-stats';
import { brand } from '@/lib/brand';

export type SupplierPDFExportType = 'all' | 'products' | 'purchases' | 'payments';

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
const formatDate = (date: any): string => {
  if (!date) return '-';
  const d = date?.toDate ? date.toDate() : new Date(date);
  return format(d, 'dd/MM/yyyy');
};

/**
 * Format number with thousands separator (1.234,56)
 */
const formatNumber = (num: number): string => {
  return num.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

export async function generateSupplierDetailPDF(
  supplier: Supplier,
  stats: SupplierStats,
  purchases: Purchase[],
  payments: SupplierPayment[],
  products: Product[],
  exportType: SupplierPDFExportType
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

  // Helper function to add page footer (minimal, professional)
  const addPageFooter = (pageNum: number) => {
    doc.setFontSize(8);
    doc.setTextColor(100, 100, 100);
    doc.text(
      `${pageNum}`,
      pageWidth / 2,
      pageHeight - 10,
      { align: 'center' }
    );
  };

  // Page 1: compact summary header

  // Add logo (top right corner, compact size)
  try {
    const logoPath = brand.logo;
    // Logo will be added at position (pageWidth - margin - 25, 15) with width 20mm
    doc.addImage(logoPath, 'PNG', pageWidth - margin - 20, 15, 20, 10);
  } catch (error) {
    console.warn('Logo could not be loaded');
  }

  // Header with supplier name and report title
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(0, 0, 0);
  doc.text(turkishToEnglish(supplier.name).toUpperCase(), margin, 20);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(120, 120, 120);
  doc.text(`Tedarikci Raporu | ${formatDate(new Date())}`, margin, 26);

  // Summary box with clean professional styling (matching table theme)
  const boxY = 32;
  const boxHeight = 18;
  const boxWidth = pageWidth - (margin * 2);

  // Draw box with simple border (no fill, matching plain table theme)
  doc.setDrawColor(180, 180, 180);
  doc.setLineWidth(0.3);
  doc.rect(margin, boxY, boxWidth, boxHeight);

  // Vertical separators for columns (lighter lines)
  const col1Width = boxWidth / 3;
  const col2Width = boxWidth / 3;

  doc.setDrawColor(200, 200, 200);
  doc.setLineWidth(0.2);
  doc.line(margin + col1Width, boxY, margin + col1Width, boxY + boxHeight);
  doc.line(margin + col1Width + col2Width, boxY, margin + col1Width + col2Width, boxY + boxHeight);

  // Summary content in 3 equal columns
  const summaryY = boxY + 5;
  const col1 = margin + 3;
  const col2 = margin + col1Width + 3;
  const col3 = margin + col1Width + col2Width + 3;

  // Column 1: Contact Info
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(40, 40, 40);
  doc.text('ILETISIM', col1, summaryY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(80, 80, 80);
  doc.text(`Tel: ${supplier.phone}`, col1, summaryY + 5);
  if (supplier.email) {
    doc.text(`E-posta: ${turkishToEnglish(supplier.email).substring(0, 22)}`, col1, summaryY + 9);
  }

  // Column 2: Financial Summary
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(40, 40, 40);
  doc.text('FINANSAL OZET', col2, summaryY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(80, 80, 80);
  doc.text(`Toplam Alis:`, col2, summaryY + 5);
  doc.setFont('helvetica', 'bold');
  doc.text(`${formatNumber(stats.totalPurchaseAmount)} TL`, col2 + 25, summaryY + 5);

  doc.setFont('helvetica', 'normal');
  doc.text(`Toplam Odeme:`, col2, summaryY + 9);
  doc.setFont('helvetica', 'bold');
  doc.text(`${formatNumber(stats.totalPaidAmount)} TL`, col2 + 25, summaryY + 9);

  // Column 3: Balance
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(40, 40, 40);
  doc.text('GUNCEL DURUM', col3, summaryY);

  doc.setFontSize(7);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(80, 80, 80);
  doc.text('Bakiye:', col3, summaryY + 5);

  doc.setFont('helvetica', 'bold');
  doc.text(`${formatNumber(stats.currentBalance)} TL`, col3 + 18, summaryY + 5);

  doc.setFont('helvetica', 'normal');
  doc.text('Urun Sayisi:', col3, summaryY + 9);

  doc.setFont('helvetica', 'bold');
  doc.text(`${products.length}`, col3 + 18, summaryY + 9);

  let yPosition = boxY + boxHeight + 12; // Start tables with some spacing after summary box
  addPageFooter(currentPage);

  // Data tables (sec 10-q financial tables style)

  // Products Table
  if (exportType === 'all' || exportType === 'products') {
    // Section title
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 0, 0);
    doc.text('URUNLER', margin, yPosition);
    yPosition += 5;

    const productsData = products.map((product, index) => [
      (index + 1).toString(),
      turkishToEnglish(product.name),
      product.barcode || '-',
      product.stock.toString(),
      formatNumber(product.averageCost),
      formatNumber(product.salePrice),
    ]);

    autoTable(doc, {
      startY: yPosition,
      head: [['#', 'Urun Adi', 'Barkod', 'Stok', 'Alis Fiyati', 'Satis Fiyati']],
      body: productsData.length > 0 ? productsData : [['Veri yok', '', '', '', '', '']],
      theme: 'plain',
      styles: {
        fontSize: 8,
        cellPadding: 2.5,
        lineColor: [220, 220, 220],
        lineWidth: 0.1,
        overflow: 'linebreak',
        cellWidth: 'wrap',
      },
      headStyles: {
        fillColor: [255, 255, 255],
        textColor: [0, 0, 0],
        fontStyle: 'bold',
        halign: 'left',
        lineWidth: 0.3,
        lineColor: [0, 0, 0],
      },
      bodyStyles: {
        textColor: [50, 50, 50],
      },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center', fontSize: 8 },
        1: { cellWidth: 'auto', halign: 'left', minCellWidth: 60 },
        2: { cellWidth: 25, halign: 'left' },
        3: { cellWidth: 15, halign: 'right' },
        4: { cellWidth: 28, halign: 'right' },
        5: { cellWidth: 28, halign: 'right' },
      },
      margin: { left: margin, right: margin },
      tableWidth: 'auto',
      didDrawPage: (data) => {
        // Add page footer on each new page
        if (data.pageNumber > currentPage) {
          currentPage = data.pageNumber;
          addPageFooter(currentPage);
        }
      },
    });
  }

  // Purchases Table
  if (exportType === 'all' || exportType === 'purchases') {
    // Add some space or new page if needed
    const finalY = (doc as any).lastAutoTable?.finalY || yPosition;
    if (finalY > pageHeight - 80) {
      doc.addPage();
      currentPage++;
      yPosition = 20;
      addPageFooter(currentPage);
    } else {
      yPosition = finalY + 10;
    }

    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 0, 0);
    doc.text('SATIN ALMALAR', margin, yPosition);
    yPosition += 5;

    // Group purchases by date with product row numbers
    const purchasesByDate = purchases.reduce((acc, purchase) => {
      const dateKey = formatDate(purchase.timestamp);
      if (!acc[dateKey]) {
        acc[dateKey] = {
          productIndices: new Set<number>(),
          totalAmount: 0,
        };
      }

      // Find product indices from the products list
      purchase.items.forEach(item => {
        const productIndex = products.findIndex(p => p.id === item.productId);
        if (productIndex !== -1) {
          acc[dateKey].productIndices.add(productIndex + 1); // Add 1 for display (1-based indexing)
        }
      });

      acc[dateKey].totalAmount += purchase.totalAmount;
      return acc;
    }, {} as Record<string, { productIndices: Set<number>; totalAmount: number }>);

    const purchasesData = Object.entries(purchasesByDate).map(([date, data], index) => {
      const sortedIndices = Array.from(data.productIndices).sort((a, b) => a - b);
      return [
        (index + 1).toString(),
        date,
        `#${sortedIndices.join(', #')} (${data.productIndices.size} urun)`,
        formatNumber(data.totalAmount),
      ];
    });

    autoTable(doc, {
      startY: yPosition,
      head: [['#', 'Tarih', 'Detay', 'Toplam Tutar']],
      body: purchasesData.length > 0 ? purchasesData : [['Veri yok', '', '', '']],
      theme: 'plain',
      styles: {
        fontSize: 8,
        cellPadding: 2.5,
        lineColor: [220, 220, 220],
        lineWidth: 0.1,
        overflow: 'linebreak',
        cellWidth: 'wrap',
      },
      headStyles: {
        fillColor: [255, 255, 255],
        textColor: [0, 0, 0],
        fontStyle: 'bold',
        halign: 'left',
        lineWidth: 0.3,
        lineColor: [0, 0, 0],
      },
      bodyStyles: {
        textColor: [50, 50, 50],
      },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 25, halign: 'left' },
        2: { cellWidth: 'auto', halign: 'left', minCellWidth: 80 }, // Auto-expand for details
        3: { cellWidth: 30, halign: 'right' },
      },
      margin: { left: margin, right: margin },
      tableWidth: 'auto',
      didDrawPage: (data) => {
        if (data.pageNumber > currentPage) {
          currentPage = data.pageNumber;
          addPageFooter(currentPage);
        }
      },
    });

    // Add detailed purchase items if needed
    if (purchases.length > 0 && exportType === 'purchases') {
      const finalY = (doc as any).lastAutoTable?.finalY || yPosition;
      if (finalY > pageHeight - 80) {
        doc.addPage();
        currentPage++;
        yPosition = 20;
        addPageFooter(currentPage);
      } else {
        yPosition = finalY + 10;
      }

      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(0, 0, 0);
      doc.text('SATIN ALMA DETAYLARI', margin, yPosition);

      let startY = yPosition + 5;

      purchases.forEach((purchase, pIndex) => {
        // Check if we need a new page
        if (startY > pageHeight - 60) {
          doc.addPage();
          currentPage++;
          startY = 20;
        }

        // Purchase header
        doc.setFontSize(10);
        doc.setFont('helvetica', 'bold');
        doc.text(`Satin Alma #${pIndex + 1} - ${formatDate(purchase.timestamp)}`, margin, startY);
        startY += 6;

        const itemsData = purchase.items.map((item, index) => [
          (index + 1).toString(),
          turkishToEnglish(item.productName),
          item.quantity.toString(),
          formatNumber(item.unitCost),
          formatNumber(item.quantity * item.unitCost),
        ]);

        autoTable(doc, {
          startY: startY,
          head: [['#', 'Urun', 'Adet', 'Birim Fiyat', 'Toplam']],
          body: itemsData,
          theme: 'plain',
          styles: {
            fontSize: 8,
            cellPadding: 2,
            lineColor: [220, 220, 220],
            lineWidth: 0.1,
          },
          headStyles: {
            fillColor: [250, 250, 250],
            textColor: [0, 0, 0],
            fontStyle: 'bold',
            halign: 'left',
            fontSize: 8,
          },
          columnStyles: {
            0: { cellWidth: 10, halign: 'center' },
            1: { cellWidth: 80, halign: 'left' },
            2: { cellWidth: 20, halign: 'right' },
            3: { cellWidth: 30, halign: 'right' },
            4: { cellWidth: 30, halign: 'right' },
          },
          margin: { left: margin, right: margin },
          didDrawPage: (data) => {
            if (data.pageNumber > currentPage) {
              currentPage = data.pageNumber;
              addPageFooter(currentPage);
            }
          },
        });

        startY = (doc as any).lastAutoTable.finalY + 10;
      });
    }
  }

  // Payments Table
  if (exportType === 'all' || exportType === 'payments') {
    const finalY = (doc as any).lastAutoTable?.finalY || yPosition;
    if (finalY > pageHeight - 80) {
      doc.addPage();
      currentPage++;
      yPosition = 20;
      addPageFooter(currentPage);
    } else {
      yPosition = finalY + 10;
    }

    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 0, 0);
    doc.text('ODEMELER', margin, yPosition);
    yPosition += 5;

    const paymentsData = payments.map((payment, index) => [
      (index + 1).toString(),
      formatDate(payment.timestamp),
      formatNumber(payment.amount),
      payment.paymentMethod || '-',
    ]);

    autoTable(doc, {
      startY: yPosition,
      head: [['#', 'Tarih', 'Tutar', 'Odeme Yontemi']],
      body: paymentsData.length > 0 ? paymentsData : [['Veri yok', '', '', '']],
      theme: 'plain',
      styles: {
        fontSize: 8,
        cellPadding: 2.5,
        lineColor: [220, 220, 220],
        lineWidth: 0.1,
        overflow: 'linebreak',
        cellWidth: 'wrap',
      },
      headStyles: {
        fillColor: [255, 255, 255],
        textColor: [0, 0, 0],
        fontStyle: 'bold',
        halign: 'left',
        lineWidth: 0.3,
        lineColor: [0, 0, 0],
      },
      bodyStyles: {
        textColor: [50, 50, 50],
      },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 25, halign: 'left' },
        2: { cellWidth: 30, halign: 'right' },
        3: { cellWidth: 'auto', halign: 'left', minCellWidth: 80 }, // Auto-expand for payment method
      },
      margin: { left: margin, right: margin },
      tableWidth: 'auto',
      didDrawPage: (data) => {
        if (data.pageNumber > currentPage) {
          currentPage = data.pageNumber;
          addPageFooter(currentPage);
        }
      },
    });
  }

  // Save the PDF
  const sanitizedName = turkishToEnglish(supplier.name).replace(/[^a-zA-Z0-9]/g, '_');
  const fileName = `${sanitizedName}_Report_${formatDate(new Date()).replace(/\//g, '-')}.pdf`;
  doc.save(fileName);
}
