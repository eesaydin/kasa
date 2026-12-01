"use client"

import { useEffect, useState } from "react"
import { Loader2 } from "lucide-react"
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

interface EditPriceModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    onConfirm: (newPrice: number) => Promise<void>
    currentPrice: number
    productName: string
}

export function EditPriceModal({
    open,
    onOpenChange,
    onConfirm,
    currentPrice,
    productName,
}: EditPriceModalProps) {
    const [price, setPrice] = useState(currentPrice.toString())
    const [isSubmitting, setIsSubmitting] = useState(false)

    useEffect(() => {
        if (open) {
            setPrice(currentPrice.toString())
        }
    }, [open, currentPrice])

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()

        const newPrice = parseFloat(price)
        if (isNaN(newPrice) || newPrice < 0) {
            return
        }

        setIsSubmitting(true)
        try {
            await onConfirm(newPrice)
            onOpenChange(false)
        } catch (error) {
            console.error("Error updating price:", error)
        } finally {
            setIsSubmitting(false)
        }
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[425px]">
                <DialogHeader>
                    <DialogTitle>Satış Fiyatı Düzenle</DialogTitle>
                    <DialogDescription>
                        "{productName}" için yeni satış fiyatını girin.
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleSubmit}>
                    <div className="grid gap-4 py-4">
                        <div className="grid grid-cols-4 items-center gap-4">
                            <Label htmlFor="sale-price" className="text-right">
                                Fiyat
                            </Label>
                            <Input
                                id="sale-price"
                                type="number"
                                step="0.01"
                                min="0"
                                value={price}
                                onChange={(e) => setPrice(e.target.value)}
                                className="col-span-3"
                                disabled={isSubmitting}
                                autoFocus
                            />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => onOpenChange(false)}
                            disabled={isSubmitting}
                        >
                            İptal
                        </Button>
                        <Button type="submit" disabled={isSubmitting}>
                            {isSubmitting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                            Kaydet
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}
