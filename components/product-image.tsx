"use client"

import React from "react"
import { Product } from "@/types"
import { cn } from "@/lib/utils"

type ProductImageOverlaySize = "sm" | "md" | "lg"

interface ProductImageProps {
  product: Pick<Product, "imageUrl" | "name" | "imageOverlayEnabled" | "imageOverlayText">
  className?: string
  imgClassName?: string
  overlaySize?: ProductImageOverlaySize
  fallback?: React.ReactNode
}

const overlaySizeClasses: Record<ProductImageOverlaySize, string> = {
  sm: "px-1.5 pb-1.5 text-[13px] leading-[0.95]",
  md: "px-2 pb-2 text-[16px] leading-[0.95]",
  lg: "px-3 pb-3 text-[22px] leading-[0.95]",
}

const overlayStroke: Record<ProductImageOverlaySize, string> = {
  sm: "0.45px white",
  md: "0.65px white",
  lg: "0.8px white",
}

export function getProductImageOverlayText(
  product: Pick<Product, "imageOverlayEnabled" | "imageOverlayText">
) {
  if (!product.imageOverlayEnabled) return ""
  return product.imageOverlayText?.trim() || ""
}

export function ProductImage({
  product,
  className,
  imgClassName,
  overlaySize = "md",
  fallback,
}: ProductImageProps) {
  const overlayText = getProductImageOverlayText(product)

  return (
    <div className={cn("relative overflow-hidden bg-muted", className)}>
      {product.imageUrl ? (
        <img
          src={product.imageUrl}
          alt={product.name}
          className={cn("h-full w-full object-cover", imgClassName)}
          referrerPolicy="no-referrer"
        />
      ) : (
        fallback
      )}

      {product.imageUrl && overlayText && (
        <div className={cn("pointer-events-none absolute inset-x-0 bottom-0 flex justify-center", overlaySizeClasses[overlaySize])}>
          <span
            className="max-w-full overflow-hidden break-words text-center font-extrabold tracking-normal text-orange-500"
            style={{
              display: "-webkit-box",
              WebkitBoxOrient: "vertical",
              WebkitLineClamp: 2,
              WebkitTextStroke: overlayStroke[overlaySize],
              paintOrder: "stroke fill",
              whiteSpace: "pre-line",
              textShadow:
                "1px 0 0 white, -1px 0 0 white, 0 1px 0 white, 0 -1px 0 white, 1px 1px 0 white, -1px -1px 0 white, 1px -1px 0 white, -1px 1px 0 white, 0 2px 2px rgba(0,0,0,0.2)",
            }}
            title={overlayText}
          >
            {overlayText}
          </span>
        </div>
      )}
    </div>
  )
}
