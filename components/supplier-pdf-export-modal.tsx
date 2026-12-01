"use client"

import { useState } from "react"
import { FileText, Package, ShoppingCart, DollarSign, Loader2 } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { SupplierPDFExportType } from "@/lib/utils/supplier-detail-pdf"

interface SupplierPDFExportModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onExport: (type: SupplierPDFExportType) => Promise<void>
  supplierName: string
}

interface ExportOption {
  type: SupplierPDFExportType
  title: string
  description: string
  icon: React.ComponentType<{ className?: string }>
}

const exportOptions: ExportOption[] = [
  {
    type: "all",
    title: "Tum Bilgiler",
    description: "Genel ozet, urunler, satin almalar ve odemeler",
    icon: FileText,
  },
  {
    type: "products",
    title: "Urunler",
    description: "Bu tedarikciden alinan tum urunlerin listesi",
    icon: Package,
  },
  {
    type: "purchases",
    title: "Satin Almalar",
    description: "Tum satin alma islemleri ve detaylari",
    icon: ShoppingCart,
  },
  {
    type: "payments",
    title: "Odemeler",
    description: "Tedarikciye yapilan tum odemeler",
    icon: DollarSign,
  },
]

export function SupplierPDFExportModal({
  open,
  onOpenChange,
  onExport,
  supplierName,
}: SupplierPDFExportModalProps) {
  const [selectedType, setSelectedType] = useState<SupplierPDFExportType>("all")
  const [isExporting, setIsExporting] = useState(false)

  const handleExport = async () => {
    setIsExporting(true)
    try {
      await onExport(selectedType)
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
            <span className="font-semibold text-foreground">{supplierName}</span> icin hangi bilgileri PDF olarak
            disa aktarmak istersiniz?
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 py-4">
          {exportOptions.map((option) => {
            const Icon = option.icon
            return (
              <button
                key={option.type}
                onClick={() => setSelectedType(option.type)}
                className={cn(
                  "flex items-start gap-4 p-4 rounded-lg border-2 transition-all hover:bg-muted/50 text-left",
                  selectedType === option.type
                    ? "border-primary bg-primary/5"
                    : "border-border"
                )}
              >
                <div
                  className={cn(
                    "p-2 rounded-md",
                    selectedType === option.type
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  )}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <div className="flex-1">
                  <h4 className="font-semibold text-foreground mb-1">
                    {option.title}
                  </h4>
                  <p className="text-sm text-muted-foreground">
                    {option.description}
                  </p>
                </div>
                <div
                  className={cn(
                    "w-5 h-5 rounded-full border-2 flex items-center justify-center mt-1",
                    selectedType === option.type
                      ? "border-primary"
                      : "border-muted-foreground"
                  )}
                >
                  {selectedType === option.type && (
                    <div className="w-3 h-3 rounded-full bg-primary" />
                  )}
                </div>
              </button>
            )
          })}
        </div>

        <div className="flex justify-end gap-3">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isExporting}
          >
            Iptal
          </Button>
          <Button onClick={handleExport} disabled={isExporting}>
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
