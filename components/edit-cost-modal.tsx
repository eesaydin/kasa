"use client"

import { useState, useEffect } from "react"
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
import { Loader2 } from "lucide-react"

interface EditCostModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    onConfirm: (newCost: number) => Promise<void>
    currentCost: number
    productName: string
}

export function EditCostModal({
    open,
    onOpenChange,
    onConfirm,
    currentCost,
    productName,
}: EditCostModalProps) {
    const [cost, setCost] = useState(currentCost.toString())
    const [isSubmitting, setIsSubmitting] = useState(false)

    useEffect(() => {
        if (open) {
            setCost(currentCost.toString())
        }
    }, [open, currentCost])

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()

        const newCost = parseFloat(cost)
        if (isNaN(newCost) || newCost < 0) {
            return // Basic validation
        }

        setIsSubmitting(true)
        try {
            await onConfirm(newCost)
            onOpenChange(false)
        } catch (error) {
            console.error("Error updating cost:", error)
        } finally {
            setIsSubmitting(false)
        }
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[425px]">
                <DialogHeader>
                    <DialogTitle>Birim Maliyet Düzenle</DialogTitle>
                    <DialogDescription>
                        "{productName}" için yeni birim maliyeti girin.
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleSubmit}>
                    <div className="grid gap-4 py-4">
                        <div className="grid grid-cols-4 items-center gap-4">
                            <Label htmlFor="cost" className="text-right">
                                Maliyet
                            </Label>
                            <Input
                                id="cost"
                                type="number"
                                step="0.01"
                                min="0"
                                value={cost}
                                onChange={(e) => setCost(e.target.value)}
                                className="col-span-3"
                                disabled={isSubmitting}
                            />
                        </div>
                        <div className="p-3 bg-yellow-500/10 rounded-lg border border-yellow-500/20 text-xs text-yellow-600 dark:text-yellow-400">
                            Dikkat: Maliyeti manuel değiştirmek, geçmiş satışların kar/zarar hesaplamasını etkilemez, ancak gelecek satışları ve stok değeri raporlarını etkiler.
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
