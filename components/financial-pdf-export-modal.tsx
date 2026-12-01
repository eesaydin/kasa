"use client"

import { useState } from "react"
import {
    TrendingUp,
    DollarSign,
    Wallet,
    PiggyBank,
    Calculator,
    Loader2,
    FileText,
} from "lucide-react"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { cn } from "@/lib/utils"
import { FinancialPDFExportOptions } from "@/lib/utils/financial-report-pdf"


interface FinancialPDFExportModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    onExport: (options: FinancialPDFExportOptions) => Promise<void>
    dateRange: string
}

interface ExportSection {
    key: keyof FinancialPDFExportOptions
    title: string
    description: string
    icon: React.ComponentType<{ className?: string }>
}

const exportSections: ExportSection[] = [
    {
        key: "salesPerformance",
        title: "Satis Performansi",
        description: "Toplam ciro, odeme yontemleri, islem adedi",
        icon: TrendingUp,
    },
    {
        key: "costsAndExpenses",
        title: "Maliyetler & Giderler",
        description: "SMM, iadeler, iade maliyeti",
        icon: DollarSign,
    },
    {
        key: "cashFlow",
        title: "Kasa Akisi",
        description: "Kasa giris, kasa cikis, net kasa",
        icon: Wallet,
    },
    {
        key: "profitability",
        title: "Karlilik",
        description: "Brut kar, net kar, kar marji, ROI",
        icon: PiggyBank,
    },
    {
        key: "calculationDetail",
        title: "Hesaplama Detayi",
        description: "Net kar hesaplama adimlari",
        icon: Calculator,
    },
]

export function FinancialPDFExportModal({
    open,
    onOpenChange,
    onExport,
    dateRange,
}: FinancialPDFExportModalProps) {
    const [selectedOptions, setSelectedOptions] = useState<FinancialPDFExportOptions>({
        salesPerformance: true,
        costsAndExpenses: true,
        cashFlow: true,
        profitability: true,
        calculationDetail: true,
    })
    const [isExporting, setIsExporting] = useState(false)

    const toggleOption = (key: keyof FinancialPDFExportOptions) => {
        setSelectedOptions((prev) => ({
            ...prev,
            [key]: !prev[key],
        }))
    }

    const selectAll = () => {
        setSelectedOptions({
            salesPerformance: true,
            costsAndExpenses: true,
            cashFlow: true,
            profitability: true,
            calculationDetail: true,
        })
    }

    const deselectAll = () => {
        setSelectedOptions({
            salesPerformance: false,
            costsAndExpenses: false,
            cashFlow: false,
            profitability: false,
            calculationDetail: false,
        })
    }

    const hasSelection = Object.values(selectedOptions).some((v) => v)
    const allSelected = Object.values(selectedOptions).every((v) => v)

    const handleExport = async () => {
        if (!hasSelection) return
        setIsExporting(true)
        try {
            await onExport(selectedOptions)
            onOpenChange(false)
        } catch (error) {
            console.error("PDF export error:", error)
        } finally {
            setIsExporting(false)
        }
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[500px]">
                <DialogHeader>
                    <DialogTitle>PDF Olarak Disa Aktar</DialogTitle>
                    <DialogDescription>
                        <span className="font-semibold text-foreground">{dateRange}</span> icin hangi bolumleri
                        dahil etmek istiyorsunuz?
                    </DialogDescription>
                </DialogHeader>

                <div className="flex justify-end gap-2 py-2">
                    <Button variant="ghost" size="sm" onClick={selectAll} disabled={allSelected}>
                        Tumunu Sec
                    </Button>
                    <Button variant="ghost" size="sm" onClick={deselectAll} disabled={!hasSelection}>
                        Temizle
                    </Button>
                </div>

                <div className="grid gap-3">
                    {exportSections.map((section) => {
                        const Icon = section.icon
                        const isSelected = selectedOptions[section.key]
                        return (
                            <div
                                key={section.key}
                                onClick={() => toggleOption(section.key)}
                                role="button"
                                tabIndex={0}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault()
                                        toggleOption(section.key)
                                    }
                                }}
                                className={cn(
                                    "flex items-start gap-4 p-4 rounded-lg border-2 transition-all hover:bg-muted/50 text-left cursor-pointer",
                                    isSelected ? "border-primary bg-primary/5" : "border-border"
                                )}
                            >
                                <div
                                    className={cn(
                                        "p-2 rounded-md",
                                        isSelected
                                            ? "bg-primary text-primary-foreground"
                                            : "bg-muted text-muted-foreground"
                                    )}
                                >
                                    <Icon className="w-5 h-5" />
                                </div>
                                <div className="flex-1">
                                    <h4 className="font-semibold text-foreground mb-1">{section.title}</h4>
                                    <p className="text-sm text-muted-foreground">{section.description}</p>
                                </div>
                                <Checkbox
                                    checked={isSelected}
                                    onCheckedChange={() => toggleOption(section.key)}
                                    onClick={(e) => e.stopPropagation()}
                                    className="mt-1"
                                />
                            </div>
                        )
                    })}
                </div>

                <div className="flex justify-end gap-3 pt-4">
                    <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isExporting}>
                        Iptal
                    </Button>
                    <Button onClick={handleExport} disabled={isExporting || !hasSelection}>
                        {isExporting ? (
                            <>
                                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                Olusturuluyor...
                            </>
                        ) : (
                            <>
                                <FileText className="w-4 h-4 mr-2" />
                                PDF Olustur
                            </>
                        )}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    )
}
