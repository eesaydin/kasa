"use client"

import { useLayoutEffect, useMemo, useRef, useState, type Ref } from "react"
import { useRouter } from "next/navigation"
import { ArrowLeft, ChevronRight, Minus, Plus, Printer } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useAuth } from "@/contexts/auth-context"
import { brand } from "@/lib/brand"
import {
  LABELS_PER_PAGE,
  LABEL_HEIGHT_MM,
  LABEL_WIDTH_MM,
  LabelSheetStyles,
  useLabelSheetPrint,
} from "@/components/label-sheet"

const MAX_FONT_PT = 28
const MIN_FONT_PT = 6
const MAX_QUANTITY = 999

interface TextFit {
  fontPt: number
  // Tek bir kelime satıra sığmıyorsa kelime ortasından bölünür
  breakWords: boolean
  overflows: boolean
}

const INITIAL_FIT: TextFit = { fontPt: MAX_FONT_PT, breakWords: false, overflows: false }

/** Metni etiketin yazı alanına sığan en büyük puntoya ayarlar. */
function fitText(inner: HTMLElement): TextFit {
  const box = inner.parentElement!

  const apply = (fontPt: number, breakWords: boolean) => {
    inner.style.fontSize = `${fontPt}pt`
    inner.style.overflowWrap = breakWords ? "anywhere" : "normal"
    return inner.offsetHeight < box.clientHeight && inner.scrollWidth <= inner.clientWidth
  }

  for (const breakWords of [false, true]) {
    for (let fontPt = MAX_FONT_PT; fontPt >= MIN_FONT_PT; fontPt -= 0.5) {
      if (apply(fontPt, breakWords)) return { fontPt, breakWords, overflows: false }
    }
  }

  return { fontPt: MIN_FONT_PT, breakWords: true, overflows: true }
}

function TextLabel({
  text,
  fit,
  innerRef,
}: {
  text: string
  fit: TextFit
  innerRef?: Ref<HTMLDivElement>
}) {
  return (
    <div className="print-label">
      <div className="label-logo">
        <img
          src={brand.logo}
          alt="Logo"
          style={{ width: "auto", height: "100%", objectFit: "contain" }}
        />
      </div>
      <div className="label-text">
        <div
          ref={innerRef}
          className="label-text-inner"
          style={{
            fontSize: `${fit.fontPt}pt`,
            overflowWrap: fit.breakWords ? "anywhere" : "normal",
          }}
        >
          {text}
        </div>
      </div>
    </div>
  )
}

export default function LabelPrintPage() {
  const [text, setText] = useState("")
  const [quantity, setQuantity] = useState(1)
  const [fit, setFit] = useState<TextFit>(INITIAL_FIT)
  const previewTextRef = useRef<HTMLDivElement>(null)
  const { printRef, schedulePrint } = useLabelSheetPrint()

  const { userProfile, loading: authLoading } = useAuth()
  const router = useRouter()
  const isAdmin = userProfile?.role === "admin"

  const labelText = text.trim()
  const canPrint = labelText.length > 0 && !fit.overflows

  useLayoutEffect(() => {
    let cancelled = false
    const run = () => {
      if (!cancelled && previewTextRef.current) setFit(fitText(previewTextRef.current))
    }

    run()
    // Yazı tipi sonradan yüklenirse ölçüler değişebilir
    void document.fonts?.ready.then(run)

    return () => {
      cancelled = true
    }
  }, [labelText, isAdmin, authLoading])

  const pageSizes = useMemo(() => {
    const sizes: number[] = []
    for (let left = quantity; left > 0; left -= LABELS_PER_PAGE) {
      sizes.push(Math.min(left, LABELS_PER_PAGE))
    }
    return sizes
  }, [quantity])

  const changeQuantity = (value: number) => {
    setQuantity(Number.isFinite(value) ? Math.max(1, Math.min(MAX_QUANTITY, Math.floor(value))) : 1)
  }

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F9FAFB] flex items-center justify-center">
        <div className="text-[13px] text-zinc-500 font-medium">Yükleniyor...</div>
      </div>
    )
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#F9FAFB] flex flex-col items-center justify-center p-6 text-center">
        <p className="text-[15px] font-medium text-zinc-900 mb-1">Erişim Yetkiniz Yok</p>
        <p className="text-[13px] text-zinc-500 mb-4">Bu sayfayı görüntülemek için yönetici yetkisi gerekmektedir.</p>
        <Button onClick={() => router.push("/products")} variant="outline" className="h-9 text-[13px] bg-white border-zinc-200 rounded-lg">
          Ürün Listesine Dön
        </Button>
      </div>
    )
  }

  return (
    <div className="label-sheet-root min-h-screen bg-[#F9FAFB] text-zinc-900 font-sans">
      <div className="no-print">
        <div className="max-w-[1100px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          <div className="flex items-center gap-1.5 mb-5">
            <button
              onClick={() => router.push("/products")}
              className="text-[13px] font-medium text-blue-600 hover:text-blue-700 transition-colors flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Ürünler
            </button>
            <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />
            <span className="text-[13px] text-zinc-500 font-medium">Etiket Yazdırma</span>
          </div>

          <div className="flex items-center justify-between gap-4 mb-6">
            <h1 className="text-[26px] sm:text-[28px] font-semibold text-zinc-900 tracking-tight">
              Etiket Yazdırma
            </h1>
            <Button
              onClick={schedulePrint}
              disabled={!canPrint}
              className="h-9 px-4 text-[13px] bg-blue-600 hover:bg-blue-700 text-white rounded-lg shadow-sm font-medium transition-colors disabled:opacity-50"
            >
              <Printer className="w-4 h-4 mr-2" />
              Yazdır ({quantity})
            </Button>
          </div>

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto] items-start">
            <div className="bg-white border border-zinc-200 rounded-xl shadow-sm p-4 space-y-5">
              <div className="space-y-2">
                <Label htmlFor="label-text">Etiket yazısı</Label>
                <Textarea
                  id="label-text"
                  autoFocus
                  rows={5}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Etikete yazılacak metin"
                  className="bg-white border-zinc-200"
                />
                {fit.overflows ? (
                  <p className="text-[12px] text-red-600">Yazı etikete sığmıyor, lütfen kısaltın.</p>
                ) : (
                  <p className="text-[12px] text-zinc-500">
                    Yazı boyutu otomatik ayarlanır. Enter ile alt satıra geçebilirsiniz.
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="label-quantity">Adet</Label>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Azalt"
                    disabled={quantity <= 1}
                    onClick={() => changeQuantity(quantity - 1)}
                  >
                    <Minus className="w-4 h-4" />
                  </Button>
                  <Input
                    id="label-quantity"
                    type="number"
                    min={1}
                    max={MAX_QUANTITY}
                    value={quantity}
                    onChange={(e) => changeQuantity(e.target.valueAsNumber)}
                    onFocus={(e) => e.target.select()}
                    className="w-20 text-center bg-white border-zinc-200"
                  />
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Artır"
                    disabled={quantity >= MAX_QUANTITY}
                    onClick={() => changeQuantity(quantity + 1)}
                  >
                    <Plus className="w-4 h-4" />
                  </Button>
                  <Button variant="outline" onClick={() => changeQuantity(LABELS_PER_PAGE)} className="text-[13px]">
                    Tam sayfa ({LABELS_PER_PAGE})
                  </Button>
                </div>
              </div>
            </div>

            <div className="bg-white border border-zinc-200 rounded-xl shadow-sm p-4">
              <h2 className="text-[14px] font-semibold text-zinc-900 mb-3">Önizleme</h2>
              {/* Baskıdaki etiketin aynısı; yalnızca ekranda büyütülür */}
              <div
                className="[--preview-scale:1.1] sm:[--preview-scale:1.8] overflow-hidden rounded-lg border border-dashed border-zinc-300 box-content mx-auto"
                style={{
                  width: `calc(${LABEL_WIDTH_MM}mm * var(--preview-scale))`,
                  height: `calc(${LABEL_HEIGHT_MM}mm * var(--preview-scale))`,
                }}
              >
                <div className="origin-top-left" style={{ transform: "scale(var(--preview-scale))", width: `${LABEL_WIDTH_MM}mm` }}>
                  <TextLabel text={labelText} fit={fit} innerRef={previewTextRef} />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="print-only" ref={printRef}>
        {canPrint &&
          pageSizes.map((size, pageIndex) => (
            <div key={pageIndex} className="print-page">
              {Array.from({ length: size }, (_, index) => (
                <TextLabel key={index} text={labelText} fit={fit} />
              ))}
            </div>
          ))}
      </div>

      <LabelSheetStyles />
    </div>
  )
}
