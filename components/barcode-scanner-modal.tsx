"use client"

import { useState, useEffect, useRef } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { X, Camera, AlertCircle, Loader2, Zap, ZapOff, SwitchCamera, CheckCircle2, Minus, Plus } from "lucide-react"
import { BrowserMultiFormatReader, NotFoundException, BarcodeFormat, DecodeHintType } from "@zxing/library"
import { cn } from "@/lib/utils"

export interface BarcodeScanFeedback {
  status?: "success" | "warning" | "error"
  title?: string
  description?: string
}

interface BarcodeScannerModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onScan: (barcode: string, quantity: number) => BarcodeScanFeedback | void
  continuous?: boolean
  scanCooldownMs?: number
  showQuantityControls?: boolean
  defaultQuantity?: number
  autoTorchOnStart?: boolean
  title?: string
  description?: string
}

// Native Scanner Interface (Barcode Detection API)
interface BarcodeDetector {
  detect: (image: ImageBitmapSource) => Promise<Array<{ rawValue: string; format: string }>>
}

declare global {
  interface Window {
    BarcodeDetector: {
      new(options?: { formats: string[] }): BarcodeDetector
      getSupportedFormats(): Promise<string[]>
    }
  }
}

const MIN_BRIGHTNESS_FOR_TORCH = 70
const MAX_SCAN_QUANTITY = 999

export function BarcodeScannerModal({
  open,
  onOpenChange,
  onScan,
  continuous = false,
  scanCooldownMs = 1200,
  showQuantityControls = false,
  defaultQuantity = 1,
  autoTorchOnStart = false,
  title = "Barkod Okut",
  description = "Kamerayı barkoda tutun.",
}: BarcodeScannerModalProps) {
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [torchEnabled, setTorchEnabled] = useState(false)
  const [torchAvailable, setTorchAvailable] = useState(false)
  const [usingNativeScanner, setUsingNativeScanner] = useState(false)
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment")
  const [scanQuantity, setScanQuantity] = useState(() => clampQuantity(defaultQuantity))
  const [scanFeedback, setScanFeedback] = useState<BarcodeScanFeedback | null>(null)
  const [isCoolingDown, setIsCoolingDown] = useState(false)

  const videoRef = useRef<HTMLVideoElement>(null)
  const codeReaderRef = useRef<BrowserMultiFormatReader | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const hasScannedRef = useRef(false)
  const scanPausedRef = useRef(false)
  const scanQuantityRef = useRef(clampQuantity(defaultQuantity))
  const onScanRef = useRef(onScan)
  const lastVisibleBarcodeRef = useRef<string | null>(null)
  const nativeIntervalRef = useRef<NodeJS.Timeout | null>(null)
  const cooldownTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const autoTorchTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const barcodeClearTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const scanSessionRef = useRef(0)
  const torchPreferenceRef = useRef<"auto" | boolean>("auto")

  function clampQuantity(value: number) {
    if (!Number.isFinite(value)) return 1
    return Math.min(MAX_SCAN_QUANTITY, Math.max(1, Math.floor(value)))
  }

  const clearCooldown = () => {
    if (cooldownTimeoutRef.current) {
      clearTimeout(cooldownTimeoutRef.current)
      cooldownTimeoutRef.current = null
    }
    scanPausedRef.current = false
    setIsCoolingDown(false)
  }

  const clearAutoTorchCheck = () => {
    if (autoTorchTimeoutRef.current) {
      clearTimeout(autoTorchTimeoutRef.current)
      autoTorchTimeoutRef.current = null
    }
  }

  const clearBarcodeResetTimer = () => {
    if (barcodeClearTimeoutRef.current) {
      clearTimeout(barcodeClearTimeoutRef.current)
      barcodeClearTimeoutRef.current = null
    }
  }

  const markBarcodeMissing = () => {
    if (!lastVisibleBarcodeRef.current || barcodeClearTimeoutRef.current) return

    barcodeClearTimeoutRef.current = setTimeout(() => {
      lastVisibleBarcodeRef.current = null
      barcodeClearTimeoutRef.current = null
    }, 350)
  }

  const markBarcodeVisible = (barcode: string) => {
    clearBarcodeResetTimer()

    if (lastVisibleBarcodeRef.current === barcode) {
      return false
    }

    lastVisibleBarcodeRef.current = barcode
    return true
  }

  const applyTorch = async (enabled: boolean, track = streamRef.current?.getVideoTracks()[0]) => {
    if (!track) return false

    try {
      await track.applyConstraints({
        advanced: [{ torch: enabled }] as any,
      })
      setTorchEnabled(enabled)
      return true
    } catch (err) {
      console.error("Torch ayarı uygulanamadı:", err)
      return false
    }
  }

  const estimateFrameBrightness = () => {
    const video = videoRef.current
    if (!video || video.readyState < video.HAVE_CURRENT_DATA || video.videoWidth === 0 || video.videoHeight === 0) {
      return null
    }

    try {
      const canvas = document.createElement("canvas")
      const sampleSize = 48
      canvas.width = sampleSize
      canvas.height = sampleSize

      const context = canvas.getContext("2d", { willReadFrequently: true })
      if (!context) return null

      context.drawImage(video, 0, 0, sampleSize, sampleSize)
      const pixels = context.getImageData(0, 0, sampleSize, sampleSize).data
      let totalBrightness = 0

      for (let index = 0; index < pixels.length; index += 4) {
        totalBrightness += (pixels[index] * 0.299) + (pixels[index + 1] * 0.587) + (pixels[index + 2] * 0.114)
      }

      return totalBrightness / (pixels.length / 4)
    } catch (err) {
      console.warn("Kamera parlaklığı ölçülemedi:", err)
      return null
    }
  }

  const applyInitialTorchPreference = (track: MediaStreamTrack, sessionId: number) => {
    const preference = torchPreferenceRef.current

    if (preference !== "auto") {
      void applyTorch(preference, track)
      return
    }

    setTorchEnabled(false)

    if (!autoTorchOnStart || facingMode !== "environment") {
      return
    }

    clearAutoTorchCheck()
    autoTorchTimeoutRef.current = setTimeout(() => {
      if (sessionId !== scanSessionRef.current || torchPreferenceRef.current !== "auto") return

      const brightness = estimateFrameBrightness()
      if (brightness !== null && brightness < MIN_BRIGHTNESS_FOR_TORCH) {
        void applyTorch(true, track)
      }
    }, 350)
  }

  useEffect(() => {
    onScanRef.current = onScan
  }, [onScan])

  useEffect(() => {
    scanQuantityRef.current = scanQuantity
  }, [scanQuantity])

  useEffect(() => {
    if (open) {
      const nextQuantity = clampQuantity(defaultQuantity)
      scanQuantityRef.current = nextQuantity
      setScanQuantity(nextQuantity)
      startScanning()
    } else {
      stopScanning()
      setError(null)
      setIsLoading(false)
      setTorchEnabled(false)
      setTorchAvailable(false)
      setUsingNativeScanner(false)
      setScanFeedback(null)
      clearCooldown()
      hasScannedRef.current = false
    }

    return () => {
      stopScanning()
    }
  }, [open, facingMode])

  const startScanning = async () => {
    const sessionId = ++scanSessionRef.current

    try {
      setError(null)
      setIsLoading(true)
      setUsingNativeScanner(false)
      setTorchAvailable(false)
      setTorchEnabled(false)
      setScanFeedback(null)
      clearCooldown()
      clearAutoTorchCheck()
      hasScannedRef.current = false

      // Prefer the native BarcodeDetector when available
      let nativeDetector: BarcodeDetector | null = null
      if ("BarcodeDetector" in window) {
        try {
          const supportedFormats = await window.BarcodeDetector.getSupportedFormats()
          if (supportedFormats.includes("ean_13") || supportedFormats.includes("code_128") || supportedFormats.includes("qr_code")) {
            nativeDetector = new window.BarcodeDetector({
              formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "qr_code"],
            })
            if (sessionId === scanSessionRef.current) {
              setUsingNativeScanner(true)
            }
          }
        } catch (e) {
          console.warn("Native scanner init failed, falling back to zxing", e)
        }
      }

      if (sessionId !== scanSessionRef.current) return

      // Setup Video Stream (Common for both methods)
      const constraints: MediaStreamConstraints = {
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280, max: 1920 },
          height: { ideal: 720, max: 1080 },
          frameRate: { ideal: 60, min: 30 },
        },
      }

      // Initialize Camera
      let stream: MediaStream
      try {
        stream = await navigator.mediaDevices.getUserMedia(constraints)
      } catch (err) {
        // Fallback for older devices if strict constraints fail
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode } })
      }

      if (sessionId !== scanSessionRef.current) {
        stream.getTracks().forEach(track => track.stop())
        return
      }

      streamRef.current = stream

      // Check Torch Support
      const track = stream.getVideoTracks()[0]
      const capabilities = (track.getCapabilities?.() || {}) as MediaTrackCapabilities & { torch?: boolean }
      const supportsTorch = Boolean(capabilities?.torch)
      setTorchAvailable(supportsTorch)

      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await new Promise<void>((resolve) => {
          if (!videoRef.current) return resolve()
          videoRef.current.onloadedmetadata = () => {
            videoRef.current?.play().then(resolve).catch(resolve)
          }
        })
      }

      if (sessionId !== scanSessionRef.current) return

      if (supportsTorch) {
        applyInitialTorchPreference(track, sessionId)
      }

      // Start Scanning Logic
      if (nativeDetector && videoRef.current) {
        // NATIVE SCANNER LOOP
        const scanLoop = async () => {
          if (sessionId !== scanSessionRef.current || !videoRef.current || hasScannedRef.current || !streamRef.current) return

          try {
            if (!scanPausedRef.current && videoRef.current.readyState === videoRef.current.HAVE_ENOUGH_DATA) {
              const barcodes = await nativeDetector.detect(videoRef.current)
              if (sessionId === scanSessionRef.current && barcodes.length > 0) {
                const shouldContinue = handleScanSuccess(barcodes[0].rawValue)
                if (!shouldContinue) return
              } else if (sessionId === scanSessionRef.current) {
                markBarcodeMissing()
              }
            }
          } catch (e) {
            // Silence detection errors (e.g. empty frame)
          }

          if (sessionId === scanSessionRef.current) {
            nativeIntervalRef.current = setTimeout(scanLoop, scanPausedRef.current ? 80 : 100)
          }
        }
        scanLoop()
      } else {
        // Fall back to ZXing

        const hints = new Map()
        hints.set(DecodeHintType.POSSIBLE_FORMATS, [
          BarcodeFormat.EAN_13,
          BarcodeFormat.EAN_8,
          BarcodeFormat.UPC_A,
          BarcodeFormat.UPC_E,
          BarcodeFormat.CODE_128,
          BarcodeFormat.QR_CODE,
        ])

        const codeReader = new BrowserMultiFormatReader(hints)
        codeReaderRef.current = codeReader

        await codeReader.decodeFromStream(
          stream,
          videoRef.current!,
          (result, err) => {
            if (sessionId === scanSessionRef.current && result && !hasScannedRef.current && !scanPausedRef.current) {
              handleScanSuccess(result.getText())
            } else if (sessionId === scanSessionRef.current && err instanceof NotFoundException) {
              markBarcodeMissing()
            }
          }
        )
      }

      if (sessionId === scanSessionRef.current) {
        setIsLoading(false)
      }
    } catch (err: any) {
      if (sessionId !== scanSessionRef.current) return

      console.error("Kamera başlatma hatası:", err)
      setIsLoading(false)
      handleCameraError(err)
    }
  }

  const normalizeScanFeedback = (feedback: BarcodeScanFeedback | void, barcode: string): BarcodeScanFeedback => ({
    status: feedback?.status ?? "success",
    title: feedback?.title ?? "Okundu",
    description: feedback?.description ?? barcode,
  })

  const handleScanSuccess = (text: string) => {
    if (hasScannedRef.current || scanPausedRef.current) return continuous
    if (!markBarcodeVisible(text)) return continuous

    let feedback: BarcodeScanFeedback | void
    try {
      feedback = onScanRef.current(text, scanQuantityRef.current)
    } catch (err) {
      console.error("Barkod işlenirken hata oluştu:", err)
      feedback = {
        status: "error",
        title: "İşlenemedi",
        description: text,
      }
    }

    const nextFeedback = normalizeScanFeedback(feedback, text)

    if ("vibrate" in navigator) {
      navigator.vibrate(nextFeedback.status === "success" ? [45, 30, 85] : 120)
    }

    if (!continuous) {
      hasScannedRef.current = true
      stopScanning()
      onOpenChange(false)
      return false
    }

    scanPausedRef.current = true
    setIsCoolingDown(true)
    setScanFeedback(nextFeedback)

    if (cooldownTimeoutRef.current) {
      clearTimeout(cooldownTimeoutRef.current)
    }

    cooldownTimeoutRef.current = setTimeout(() => {
      scanPausedRef.current = false
      setIsCoolingDown(false)
      setScanFeedback(null)
      cooldownTimeoutRef.current = null
    }, Math.max(300, scanCooldownMs))

    return true
  }

  const handleCameraError = (err: any) => {
    if (err?.name === "NotAllowedError") {
      setError("Kamera erişimi reddedildi. Lütfen tarayıcı ayarlarından kamera iznini açın.")
    } else if (err?.name === "NotFoundError") {
      setError("Kamera bulunamadı. Cihazınızda kamera olduğundan emin olun.")
    } else if (err?.name === "NotSupportedError") {
      setError("Bu tarayıcı kamera erişimini desteklemiyor.")
    } else if (err?.name === "NotReadableError") {
      setError("Kamera başka bir uygulama tarafından kullanılıyor olabilir.")
    } else if (err?.name === "SecurityError" || err?.message?.includes("secure")) {
      setError("HTTPS bağlantısı gerekli. Uygulamayı güvenli bağlantı ile açın.")
    } else {
      setError(`Kamera başlatılamadı: ${err?.message || "Bilinmeyen hata"}`)
    }
  }

  const stopScanning = () => {
    scanSessionRef.current += 1
    clearCooldown()
    clearAutoTorchCheck()
    clearBarcodeResetTimer()
    lastVisibleBarcodeRef.current = null

    // Stop Native Loop
    if (nativeIntervalRef.current) {
      clearTimeout(nativeIntervalRef.current)
      nativeIntervalRef.current = null
    }

    // Stop Stream
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop())
      streamRef.current = null
    }

    // Stop ZXing
    if (codeReaderRef.current) {
      codeReaderRef.current.reset()
      codeReaderRef.current = null
    }
  }

  const toggleTorch = async () => {
    if (!streamRef.current) return

    const nextTorchState = !torchEnabled
    torchPreferenceRef.current = nextTorchState
    await applyTorch(nextTorchState)
  }

  const switchCamera = () => {
    if (isLoading) return

    setTorchEnabled(false)
    setTorchAvailable(false)
    setFacingMode((currentMode) => currentMode === "environment" ? "user" : "environment")
  }

  const handleClose = () => {
    stopScanning()
    onOpenChange(false)
  }

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      handleClose()
    }
  }

  const changeScanQuantity = (nextQuantity: number) => {
    const clampedQuantity = clampQuantity(nextQuantity)
    scanQuantityRef.current = clampedQuantity
    setScanQuantity(clampedQuantity)
  }

  const feedbackStatus = scanFeedback?.status
  const frameColorClass = feedbackStatus === "success"
    ? "border-emerald-400"
    : feedbackStatus === "error"
      ? "border-red-400"
      : feedbackStatus === "warning"
        ? "border-amber-400"
        : "border-primary"
  const feedbackIconClass = feedbackStatus === "success"
    ? "bg-emerald-500"
    : feedbackStatus === "error"
      ? "bg-red-500"
      : "bg-amber-500"

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[95vh] sm:max-h-[90vh] p-4 sm:p-6">
        <DialogHeader className="pb-2">
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
            <Camera className="w-4 h-4 sm:w-5 sm:h-5" />
            {title} {usingNativeScanner && <span className="text-[10px] bg-green-100 text-green-700 px-2 py-0.5 rounded-full ml-2">TURBO</span>}
          </DialogTitle>
          <DialogDescription className="text-xs sm:text-sm">
            {description}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 sm:space-y-4">
          {/* Scanner Video */}
          <div className={cn("relative rounded-lg overflow-hidden border-2 bg-black aspect-square max-h-[60vh] transition-colors duration-200", frameColorClass)}>
            <video
              ref={videoRef}
              className={`w-full h-full object-cover ${facingMode === "user" ? "-scale-x-100" : ""}`}
              playsInline
              muted
            />

            {/* Loading Overlay */}
            {isLoading && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/50 z-20">
                <div className="text-center text-white">
                  <Loader2 className="w-12 h-12 mx-auto mb-2 animate-spin" />
                  <p className="text-sm">Kamera açılıyor...</p>
                </div>
              </div>
            )}

            {/* Scanning Frame with Animation */}
            {!isLoading && !error && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                <div className={cn("relative w-[70%] h-[40%] border-4 rounded-lg shadow-[0_0_0_9999px_rgba(0,0,0,0.5)] transition-colors duration-200", frameColorClass)}>
                  {/* Corner markers */}
                  <div className="absolute top-0 left-0 w-4 h-4 border-t-4 border-l-4 border-white -mt-1 -ml-1"></div>
                  <div className="absolute top-0 right-0 w-4 h-4 border-t-4 border-r-4 border-white -mt-1 -mr-1"></div>
                  <div className="absolute bottom-0 left-0 w-4 h-4 border-b-4 border-l-4 border-white -mb-1 -ml-1"></div>
                  <div className="absolute bottom-0 right-0 w-4 h-4 border-b-4 border-r-4 border-white -mb-1 -mr-1"></div>

                  {!isCoolingDown && (
                    <div className="absolute inset-x-0 h-0.5 bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.8)] opacity-80 animate-[scan-line_2s_ease-in-out_infinite]" />
                  )}
                </div>

                <p className="absolute bottom-6 text-white text-xs sm:text-sm font-medium bg-black/60 px-3 py-1.5 rounded-full backdrop-blur-sm">
                  {isCoolingDown ? scanFeedback?.title ?? "Okundu" : "Barkodu çerçeveye hizalayın"}
                </p>
              </div>
            )}

            {scanFeedback && (
              <div className="absolute inset-0 z-20 pointer-events-none flex items-center justify-center bg-black/20" aria-live="polite">
                <div className="flex flex-col items-center gap-2 text-center text-white px-6">
                  <div className={cn("h-16 w-16 rounded-full flex items-center justify-center shadow-lg animate-[scan-pop_180ms_ease-out]", feedbackIconClass)}>
                    {feedbackStatus === "success" ? (
                      <CheckCircle2 className="h-9 w-9" />
                    ) : (
                      <AlertCircle className="h-9 w-9" />
                    )}
                  </div>
                  <div className="rounded-md bg-black/65 px-3 py-2 backdrop-blur-sm">
                    <p className="text-sm font-semibold">{scanFeedback.title}</p>
                    {scanFeedback.description && (
                      <p className="text-xs text-white/85 mt-0.5 line-clamp-2">{scanFeedback.description}</p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Torch/Flashlight Toggle Button */}
            {!isLoading && !error && torchAvailable && (
              <Button
                variant="outline"
                size="icon"
                className="absolute bottom-4 right-4 z-30 bg-black/50 border-white/30 hover:bg-black/70 backdrop-blur-sm"
                onClick={toggleTorch}
                title={torchEnabled ? "Flaşı kapat" : "Flaşı aç"}
                aria-label={torchEnabled ? "Flaşı kapat" : "Flaşı aç"}
              >
                {torchEnabled ? (
                  <ZapOff className="w-5 h-5 text-yellow-400" />
                ) : (
                  <Zap className="w-5 h-5 text-white" />
                )}
              </Button>
            )}

            {/* Front/Rear Camera Toggle */}
            {!isLoading && !error && (
              <Button
                variant="outline"
                size="icon"
                className="absolute top-4 right-4 z-30 bg-black/50 border-white/30 hover:bg-black/70 backdrop-blur-sm"
                onClick={switchCamera}
                title={facingMode === "environment" ? "Ön kameraya geç" : "Arka kameraya geç"}
                aria-label={facingMode === "environment" ? "Ön kameraya geç" : "Arka kameraya geç"}
              >
                <SwitchCamera className="w-5 h-5 text-white" />
              </Button>
            )}
          </div>

          {showQuantityControls && !error && (
            <div className="flex items-center justify-between gap-3 rounded-md border bg-muted/40 px-3 py-2">
              <span className="text-sm font-medium text-foreground">Okutma adedi</span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-9 w-9"
                  onClick={() => changeScanQuantity(scanQuantity - 1)}
                  disabled={scanQuantity <= 1}
                  title="Adedi azalt"
                  aria-label="Adedi azalt"
                >
                  <Minus className="h-4 w-4" />
                </Button>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={MAX_SCAN_QUANTITY}
                  value={scanQuantity}
                  onChange={(event) => changeScanQuantity(Number(event.target.value))}
                  className="h-9 w-14 rounded-md border bg-background text-center text-sm font-semibold outline-none focus:ring-2 focus:ring-primary"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-9 w-9"
                  onClick={() => changeScanQuantity(scanQuantity + 1)}
                  disabled={scanQuantity >= MAX_SCAN_QUANTITY}
                  title="Adedi artır"
                  aria-label="Adedi artır"
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {/* Error Message */}
          {error && (
            <div className="p-4 bg-destructive/10 border border-destructive/30 rounded-lg">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-destructive mt-0.5 flex-shrink-0" />
                <div className="flex-1">
                  <p className="text-sm text-destructive font-semibold mb-1">Kamera Hatası</p>
                  <p className="text-sm text-destructive/80">{error}</p>
                  {error.includes("HTTPS") && (
                    <div className="mt-3 p-3 bg-blue-500/10 border border-blue-500/30 rounded">
                      <p className="text-xs text-blue-600">
                        <strong>Çözüm:</strong> Uygulamayı Firebase Hosting'e deploy edin.
                      </p>
                    </div>
                  )}
                  <Button
                    onClick={startScanning}
                    className="mt-3 w-full"
                    variant="outline"
                    size="sm"
                  >
                    Tekrar Dene
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Info */}
          {!error && (
            <div className="text-[10px] sm:text-xs text-muted-foreground text-center">
              <p>{isCoolingDown ? "Sonraki okutma hazırlanıyor." : "Otomatik olarak odaklanır ve okur."}</p>
            </div>
          )}

          {/* Close Button */}
          <Button onClick={handleClose} variant="outline" className="w-full h-10 sm:h-11 text-sm">
            <X className="w-4 h-4 mr-2" />
            Kapat
          </Button>
        </div>
      </DialogContent>

      {/* CSS Animation */}
      <style jsx>{`
        @keyframes scan-line {
          0% {
            top: 0;
            opacity: 0;
          }
          10% {
             opacity: 1;
          }
          90% {
             opacity: 1;
          }
          100% {
            top: 100%;
            opacity: 0;
          }
        }

        @keyframes scan-pop {
          0% {
            transform: scale(0.88);
            opacity: 0;
          }
          100% {
            transform: scale(1);
            opacity: 1;
          }
        }
      `}</style>
    </Dialog>
  )
}
