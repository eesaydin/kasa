"use client"

import { useCallback, useEffect, useRef } from "react"

// Barkod ve etiket yazdırma sayfalarının ortak A4 (3x7) baskı düzeni.
// Ölçüler fiziksel etiket kağıdına göredir; iki sayfa da buradan beslenir.

const BARCODE_SHEET = {
  widthMm: 210,
  heightMm: 297,
  columns: 3,
  rows: 7,
  marginTopMm: 0,
  marginRightMm: 0,
  marginBottomMm: 0,
  marginLeftMm: 0,
  columnGapMm: 0,
  rowGapMm: 0,
} as const

const BARCODE_ARTWORK = {
  widthMm: 52,
  heightMm: 9,
} as const

export const LABELS_PER_PAGE = BARCODE_SHEET.columns * BARCODE_SHEET.rows
export const LABEL_WIDTH_MM =
  (BARCODE_SHEET.widthMm -
    BARCODE_SHEET.marginLeftMm -
    BARCODE_SHEET.marginRightMm -
    BARCODE_SHEET.columnGapMm * (BARCODE_SHEET.columns - 1)) /
  BARCODE_SHEET.columns
export const LABEL_HEIGHT_MM =
  (BARCODE_SHEET.heightMm -
    BARCODE_SHEET.marginTopMm -
    BARCODE_SHEET.marginBottomMm -
    BARCODE_SHEET.rowGapMm * (BARCODE_SHEET.rows - 1)) /
  BARCODE_SHEET.rows

const mm = (value: number) => `${Number(value.toFixed(4))}mm`

async function waitForPrintAssets(root: HTMLElement | null) {
  if (!root) return

  const images = Array.from(root.querySelectorAll("img"))

  await Promise.all(
    images.map(
      (image) =>
        new Promise<void>((resolve) => {
          if (image.complete) {
            resolve()
            return
          }

          const done = () => resolve()
          image.addEventListener("load", done, { once: true })
          image.addEventListener("error", done, { once: true })
        })
    )
  )

  await document.fonts?.ready.catch(() => undefined)
}

export function useLabelSheetPrint() {
  const printRef = useRef<HTMLDivElement>(null)
  const printTimeoutRef = useRef<number | null>(null)

  const schedulePrint = useCallback(() => {
    if (printTimeoutRef.current) {
      window.clearTimeout(printTimeoutRef.current)
    }

    printTimeoutRef.current = window.setTimeout(() => {
      printTimeoutRef.current = null

      void waitForPrintAssets(printRef.current).then(() => {
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => window.print())
        })
      })
    }, 250)
  }, [])

  useEffect(() => {
    return () => {
      if (printTimeoutRef.current) {
        window.clearTimeout(printTimeoutRef.current)
      }
    }
  }, [])

  return { printRef, schedulePrint }
}

export function LabelSheetStyles() {
  return (
    <style jsx global>{`
      .label-sheet-root {
        --barcode-sheet-width: ${mm(BARCODE_SHEET.widthMm)};
        --barcode-sheet-height: ${mm(BARCODE_SHEET.heightMm)};
        --barcode-sheet-margin-top: ${mm(BARCODE_SHEET.marginTopMm)};
        --barcode-sheet-margin-right: ${mm(BARCODE_SHEET.marginRightMm)};
        --barcode-sheet-margin-bottom: ${mm(BARCODE_SHEET.marginBottomMm)};
        --barcode-sheet-margin-left: ${mm(BARCODE_SHEET.marginLeftMm)};
        --barcode-column-gap: ${mm(BARCODE_SHEET.columnGapMm)};
        --barcode-row-gap: ${mm(BARCODE_SHEET.rowGapMm)};
        --barcode-label-width: ${mm(LABEL_WIDTH_MM)};
        --barcode-label-height: ${mm(LABEL_HEIGHT_MM)};
        --barcode-artwork-width: ${mm(BARCODE_ARTWORK.widthMm)};
        --barcode-artwork-height: ${mm(BARCODE_ARTWORK.heightMm)};
      }

      /* Etiket kuralları: hem baskıda hem ekran önizlemesinde geçerli */
      .print-label {
        width: var(--barcode-label-width) !important;
        height: var(--barcode-label-height) !important;
        min-width: var(--barcode-label-width) !important;
        min-height: var(--barcode-label-height) !important;
        max-width: var(--barcode-label-width) !important;
        max-height: var(--barcode-label-height) !important;
        padding: 1.8mm 2.5mm 1.6mm;
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
        text-align: center;
        page-break-inside: avoid;
        break-inside: avoid;
        overflow: hidden;
        background: #fff;
        transform: none !important;
        zoom: 1 !important;
      }

      .label-logo {
        width: 100%;
        height: 11mm;
        display: flex;
        align-items: center;
        justify-content: center;
        margin: 0 0 0.8mm;
        flex-shrink: 0;
        overflow: hidden;
      }

      .label-logo img {
        max-height: 100%;
        max-width: 100%;
        width: auto;
        height: 100%;
        object-fit: contain;
      }
      
      .label-separator {
        width: 80%;
        height: 0.2mm;
        background-color: #000;
        margin: 0 0 0.8mm;
        flex-shrink: 0;
      }

      .label-barcode {
        display: flex;
        align-items: center;
        justify-content: center;
        width: var(--barcode-artwork-width);
        height: var(--barcode-artwork-height);
        max-width: 100% !important;
        flex-shrink: 0;
        overflow: hidden;
        margin: 0 0 1mm;
      }

      .label-barcode-svg,
      .label-barcode svg {
        display: block !important;
        width: auto !important;
        height: var(--barcode-artwork-height) !important;
        max-width: var(--barcode-artwork-width) !important;
        max-height: var(--barcode-artwork-height) !important;
        overflow: visible !important;
        shape-rendering: crispEdges;
      }

      .label-name {
        width: 100%;
        height: 7.4mm;
        max-height: 7.4mm;
        min-height: 0;
        font-size: 8.5pt;
        font-weight: bold;
        line-height: 1.05;
        overflow: hidden;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        flex-shrink: 0;
        overflow-wrap: anywhere;
        word-break: break-word;
      }

      /* Serbest metin: barkod (9mm + 1mm) ve ürün adının (7.4mm) kapladığı alanın aynısı */
      .label-text {
        width: 60mm;
        height: 17.4mm;
        /* Barkod etiketindeki çizginin payı: logo aynı konumda kalsın */
        margin-top: 1mm;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        overflow: hidden;
      }

      .label-text-inner {
        width: 100%;
        font-weight: bold;
        line-height: 1.1;
        white-space: pre-wrap;
      }

      @media print {
        @page {
          size: A4 portrait;
          margin: 0;
        }

        *,
        *::before,
        *::after {
          box-sizing: border-box !important;
        }

        html,
        body {
          width: 210mm !important;
          min-width: 210mm !important;
          margin: 0 !important;
          padding: 0 !important;
          overflow: visible !important;
          background: #fff !important;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }

        body * {
          visibility: hidden !important;
        }

        .print-only,
        .print-only * {
          visibility: visible !important;
        }

        img {
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }

        main,
        .label-sheet-root {
          width: 210mm !important;
          min-width: 210mm !important;
          height: auto !important;
          min-height: 0 !important;
          margin: 0 !important;
          padding: 0 !important;
          overflow: visible !important;
          background: #fff !important;
        }

        .print-only {
          display: block !important;
          position: static !important;
          inset: auto !important;
          width: var(--barcode-sheet-width) !important;
          height: auto !important;
          margin: 0 !important;
          padding: 0 !important;
          overflow: visible !important;
          transform: none !important;
          zoom: 1 !important;
        }

        header,
        nav,
        aside,
        .sidebar,
        [data-sidebar],
        .no-print {
          display: none !important;
        }

        .print-page {
          display: grid !important;
          grid-template-columns: repeat(${BARCODE_SHEET.columns}, var(--barcode-label-width));
          grid-template-rows: repeat(${BARCODE_SHEET.rows}, var(--barcode-label-height));
          column-gap: var(--barcode-column-gap);
          row-gap: var(--barcode-row-gap);
          width: var(--barcode-sheet-width) !important;
          height: var(--barcode-sheet-height) !important;
          min-width: var(--barcode-sheet-width) !important;
          min-height: var(--barcode-sheet-height) !important;
          max-width: var(--barcode-sheet-width) !important;
          max-height: var(--barcode-sheet-height) !important;
          margin: 0 !important;
          padding: var(--barcode-sheet-margin-top) var(--barcode-sheet-margin-right) var(--barcode-sheet-margin-bottom) var(--barcode-sheet-margin-left) !important;
          overflow: hidden !important;
          break-after: page;
          page-break-after: always;
          break-inside: avoid;
          page-break-inside: avoid;
          transform: none !important;
          zoom: 1 !important;
        }

        .print-page:last-child {
          break-after: auto;
          page-break-after: auto;
        }
      }

      @media screen {
        .print-only {
          display: block;
          position: fixed;
          top: 0;
          left: -10000mm;
          width: var(--barcode-sheet-width);
          height: var(--barcode-sheet-height);
          overflow: hidden;
          visibility: hidden;
          pointer-events: none;
        }
      }
    `}</style>
  )
}
