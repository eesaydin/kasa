"use client"

import { cloneElement, useCallback, useEffect, useRef, useState, type HTMLAttributes, type PointerEvent, type ReactElement } from "react"
import { createPortal } from "react-dom"
import { ProductImage } from "@/components/product-image"
import { cn } from "@/lib/utils"
import { formatCurrency, formatNumber } from "@/lib/utils/number-format"
import { previewPosition } from "@/lib/utils/preview-position"
import type { Product } from "@/types"

const OPEN_DELAY_MS = 400

type PreviewImage = Pick<Product, "imageUrl" | "name"> & Partial<Pick<Product, "imageOverlayEnabled" | "imageOverlayText">>

export interface PreviewFact {
  label: string
  value: string
  danger?: boolean
}

/**
 * Fareyle üzerinde durulan öğenin resmini büyük gösterir.
 * Pencere fareyi yakalamaz; altındaki satırlar tıklanabilir kalır. Resmi olmayan ürünlerde açılmaz.
 */
export function ImagePreview({ image, facts, children }: {
  image: PreviewImage
  facts: PreviewFact[]
  children: ReactElement<HTMLAttributes<HTMLElement>>
}) {
  const [position, setPosition] = useState<ReturnType<typeof previewPosition> | null>(null)
  const timerRef = useRef<number | undefined>(undefined)

  const close = useCallback(() => {
    window.clearTimeout(timerRef.current)
    setPosition(null)
  }, [])

  useEffect(() => () => window.clearTimeout(timerRef.current), [])

  useEffect(() => {
    if (!position) return
    window.addEventListener("scroll", close, true)
    window.addEventListener("resize", close)
    window.addEventListener("keydown", close)
    return () => {
      window.removeEventListener("scroll", close, true)
      window.removeEventListener("resize", close)
      window.removeEventListener("keydown", close)
    }
  }, [position, close])

  const open = (event: PointerEvent<HTMLElement>) => {
    // Dokunmatik ekranda "üzerine gelme" yok; dokunuş seçim içindir.
    if (event.pointerType !== "mouse") return
    const element = event.currentTarget
    const pointerX = event.clientX
    window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      if (!element.isConnected) return
      const { left, right, top, bottom } = element.getBoundingClientRect()
      setPosition(previewPosition({ left, right, top, bottom, pointerX }, { width: window.innerWidth, height: window.innerHeight }))
    }, OPEN_DELAY_MS)
  }

  if (!image.imageUrl) return children

  return (
    <>
      {cloneElement(children, { onPointerEnter: open, onPointerLeave: close, onPointerDown: close })}
      {position && createPortal(
        <div
          aria-hidden
          className="pointer-events-none fixed z-[100] overflow-hidden rounded-xl border border-zinc-200 bg-white font-sans text-zinc-900 shadow-xl shadow-zinc-950/10 animate-in fade-in-0 duration-150"
          style={position}
        >
          <ProductImage product={image} className="aspect-square w-full bg-white" imgClassName="object-contain" overlaySize="lg" />
          <div className="border-t border-zinc-100 p-3.5">
            <p className="line-clamp-2 break-words text-[14px] font-semibold leading-snug">{image.name}</p>
            <dl className="mt-2.5 flex gap-5">
              {facts.map((fact) => (
                <div key={fact.label} className="min-w-0">
                  <dt className="text-[11px] text-zinc-500">{fact.label}</dt>
                  <dd className={cn("mt-0.5 truncate text-[13px] font-medium tabular-nums", fact.danger && "text-red-600")}>{fact.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>,
        document.body
      )}
    </>
  )
}

/** Panel ürünü için önizleme. Kasa ekranı müşteriye de göründüğünden alış ve kâr gösterilmez. */
export function ProductPreview({ product, children }: {
  product: Product | undefined
  children: ReactElement<HTMLAttributes<HTMLElement>>
}) {
  if (!product) return children
  const facts: PreviewFact[] = [
    { label: "Fiyat", value: formatCurrency(product.salePrice) },
    { label: "Stok", value: `${formatNumber(product.stock, product.unit === "kg" ? 2 : 0)} ${product.unit}`, danger: product.stock <= 0 },
  ]
  if (product.barcode) facts.push({ label: "Barkod", value: product.barcode })
  return <ImagePreview image={product} facts={facts}>{children}</ImagePreview>
}
