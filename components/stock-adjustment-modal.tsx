"use client"

import { useState, useEffect } from "react"
import { AlertTriangle, Loader2, ArrowUp, ArrowDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"

interface StockAdjustmentModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    onConfirm: (quantity: number, reason: string) => Promise<void>
    productName: string
    currentStock: number
    unit: string
}

export function StockAdjustmentModal({
    open,
    onOpenChange,
    onConfirm,
    productName,
    currentStock,
    unit,
}: StockAdjustmentModalProps) {
    const [step, setStep] = useState<1 | 2>(1)
    const [newStock, setNewStock] = useState<string>("")
    const [reason, setReason] = useState("")
    const [loading, setLoading] = useState(false)

    // Reset state when modal opens
    useEffect(() => {
        if (open) {
            setNewStock(currentStock.toString())
            setStep(1)
            setReason("")
        }
    }, [open, currentStock])

    const handleClose = () => {
        onOpenChange(false)
    }

    const handleNext = () => {
        const stockVal = parseFloat(newStock)
        if (newStock === "" || isNaN(stockVal)) return
        setStep(2)
    }

    const getDifference = () => {
        const stockVal = parseFloat(newStock)
        if (isNaN(stockVal)) return 0
        return stockVal - currentStock
    }

    const handleConfirm = async () => {
        setLoading(true)
        try {
            const diff = getDifference()
            await onConfirm(diff, reason)
            handleClose()
        } catch (error) {
            console.error("Error adjusting stock:", error)
        } finally {
            setLoading(false)
        }
    }

    const difference = getDifference()
    const isIncrease = difference > 0
    const isDecrease = difference < 0
    const isNoChange = difference === 0

    return (
        <Dialog open={open} onOpenChange={handleClose}>
            <DialogContent className="sm:max-w-[425px]">
                <DialogHeader>
                    <DialogTitle>
                        {step === 1 ? "Stok Düzenleme" : "Stok Güncelleme Onayı"}
                    </DialogTitle>
                    <DialogDescription>
                        {step === 1
                            ? `"${productName}" ürünü için yeni stok miktarını girin.`
                            : "Lütfen yapılacak değişikliği onaylayın."}
                    </DialogDescription>
                </DialogHeader>

                {step === 1 ? (
                    <div className="grid gap-4 py-4">
                        <div className="grid grid-cols-2 gap-4">
                            <div className="grid gap-2">
                                <Label htmlFor="current-stock">Mevcut Stok</Label>
                                <div className="p-2 bg-muted rounded-md text-sm font-medium border text-center">
                                    {currentStock} {unit}
                                </div>
                            </div>
                            <div className="grid gap-2">
                                <Label htmlFor="new-stock">Yeni Stok</Label>
                                <Input
                                    id="new-stock"
                                    type="number"
                                    step="0.01"
                                    placeholder="0.00"
                                    value={newStock}
                                    onChange={(e) => setNewStock(e.target.value)}
                                    className={cn(
                                        "text-center font-bold",
                                        isIncrease && "text-green-600 border-green-200 bg-green-50",
                                        isDecrease && "text-red-600 border-red-200 bg-red-50"
                                    )}
                                />
                            </div>
                        </div>

                        {!isNoChange && (
                            <div className={cn(
                                "flex items-center justify-center gap-2 p-2 rounded-md text-sm font-medium",
                                isIncrease ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"
                            )}>
                                {isIncrease ? <ArrowUp className="w-4 h-4" /> : <ArrowDown className="w-4 h-4" />}
                                <span>
                                    {Math.abs(difference).toFixed(2)} {unit} {isIncrease ? "eklenecek" : "azaltılacak"}
                                </span>
                            </div>
                        )}

                        <div className="grid gap-2">
                            <Label htmlFor="reason">Sebep (Opsiyonel)</Label>
                            <Textarea
                                id="reason"
                                placeholder="Örn: Sayım farkı, yeni mal girişi, zayi vb."
                                value={reason}
                                onChange={(e) => setReason(e.target.value)}
                            />
                        </div>
                    </div>
                ) : (
                    <div className="py-4">
                        <div className="bg-muted/50 p-4 rounded-lg border flex flex-col gap-4">
                            <div className="flex items-center justify-between text-sm">
                                <span className="text-muted-foreground">Eski Stok:</span>
                                <span className="font-mono">{currentStock} {unit}</span>
                            </div>

                            <div className="flex items-center justify-center text-muted-foreground">
                                <ArrowDown className="w-4 h-4" />
                            </div>

                            <div className="flex items-center justify-between text-base font-bold">
                                <span>Yeni Stok:</span>
                                <span className={cn(
                                    isIncrease ? "text-green-600" : isDecrease ? "text-red-600" : ""
                                )}>
                                    {newStock} {unit}
                                </span>
                            </div>

                            <div className="border-t pt-3 mt-1">
                                <div className="flex items-center gap-3">
                                    <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0" />
                                    <div className="text-xs text-muted-foreground">
                                        Bu işlem stok miktarını <strong>{isIncrease ? "artıracak" : "azaltacak"}</strong> ve log kayıtlarına işlenecektir. Kasa veya cari hesaplara etki etmez.
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                <DialogFooter>
                    {step === 1 ? (
                        <>
                            <Button variant="outline" onClick={handleClose}>İptal</Button>
                            <Button
                                onClick={handleNext}
                                disabled={isNoChange || newStock === ""}
                            >
                                Devam Et
                            </Button>
                        </>
                    ) : (
                        <>
                            <Button variant="outline" onClick={() => setStep(1)} disabled={loading}>
                                Geri Dön
                            </Button>
                            <Button
                                variant={isDecrease ? "destructive" : "default"}
                                onClick={handleConfirm}
                                disabled={loading}
                            >
                                {loading ? (
                                    <>
                                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                        İşleniyor...
                                    </>
                                ) : (
                                    "Onayla ve Güncelle"
                                )}
                            </Button>
                        </>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
