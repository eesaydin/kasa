"use client"

import { AlertTriangle } from "lucide-react"
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog"

interface StockDepletionModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    depletedProducts: string[]
}

export function StockDepletionModal({
    open,
    onOpenChange,
    depletedProducts,
}: StockDepletionModalProps) {
    return (
        <AlertDialog open={open} onOpenChange={onOpenChange}>
            <AlertDialogContent className="max-w-md border-destructive/50">
                <AlertDialogHeader>
                    <div className="flex items-center gap-2 text-destructive mb-2">
                        <AlertTriangle className="h-6 w-6" />
                        <AlertDialogTitle>Stok Tükendi!</AlertDialogTitle>
                    </div>
                    <AlertDialogDescription className="text-base">
                        Aşağıdaki ürünlerin stoğu tükendi. Lütfen online satış platformlarında (Trendyol, Getir, Yemeksepeti vb.) satışı durdurmayı unutmayın.
                    </AlertDialogDescription>
                    <div className="mt-4 p-3 bg-muted rounded-md border border-border">
                        <ul className="list-disc list-inside space-y-1">
                            {depletedProducts.map((productName, index) => (
                                <li key={index} className="font-medium text-foreground">
                                    {productName}
                                </li>
                            ))}
                        </ul>
                    </div>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogAction
                        onClick={() => onOpenChange(false)}
                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    >
                        Anlaşıldı
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    )
}
