"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { X, Loader2 } from "lucide-react"
import { useSupplierActions } from "@/hooks/use-suppliers"
import { useToast } from "@/hooks/use-toast"
import { Supplier } from "@/types"

interface AddSupplierModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  supplier?: Supplier | null // Düzenleme modu için
}

export function AddSupplierModal({ open, onOpenChange, supplier }: AddSupplierModalProps) {
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [email, setEmail] = useState("")
  const [address, setAddress] = useState("")

  const { addSupplier, updateSupplier, isProcessing } = useSupplierActions()
  const { toast } = useToast()

  const isEditMode = !!supplier

  // Düzenleme modundaysa formu doldur
  useEffect(() => {
    if (supplier) {
      setName(supplier.name)
      setPhone(supplier.phone)
      setEmail(supplier.email || "")
      setAddress(supplier.address || "")
    } else {
      resetForm()
    }
  }, [supplier, open])

  const resetForm = () => {
    setName("")
    setPhone("")
    setEmail("")
    setAddress("")
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!name.trim() || !phone.trim()) {
      toast({
        title: "Hata",
        description: "Tedarikçi adı ve telefon zorunludur",
        variant: "destructive",
      })
      return
    }

    try {
      if (isEditMode) {
        await updateSupplier(supplier!.id, {
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim() || null,
          address: address.trim() || null,
        })
        toast({
          title: "Başarılı",
          description: `${name} başarıyla güncellendi`,
        })
      } else {
        await addSupplier(
          name.trim(),
          phone.trim(),
          email.trim() || null,
          address.trim() || null
        )
        toast({
          title: "Başarılı",
          description: `${name} başarıyla eklendi`,
        })
      }
      onOpenChange(false)
      resetForm()
    } catch (error: any) {
      toast({
        title: "Hata",
        description: error.message || "İşlem başarısız",
        variant: "destructive",
      })
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-2 sm:p-4 z-50">
      <Card className="w-full max-w-md bg-card border border-border max-h-[95vh] sm:max-h-[90vh] overflow-y-auto">
        <div className="p-4 sm:p-6">
          {/* Header */}
          <div className="flex items-center justify-between mb-4 sm:mb-6">
            <h2 className="text-lg sm:text-xl font-bold text-foreground">
              {isEditMode ? "Tedarikçi Düzenle" : "Yeni Tedarikçi"}
            </h2>
            <button
              onClick={() => onOpenChange(false)}
              className="text-muted-foreground hover:text-foreground p-1"
              disabled={isProcessing}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-3 sm:space-y-4">
            <div>
              <Label htmlFor="name" className="text-xs sm:text-sm">Tedarikçi Adı *</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="ABC Pet"
                disabled={isProcessing}
                required
                className="h-10 mt-1"
              />
            </div>

            <div>
              <Label htmlFor="phone" className="text-xs sm:text-sm">Telefon *</Label>
              <Input
                id="phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="05XX XXX XX XX"
                disabled={isProcessing}
                required
                className="h-10 mt-1"
              />
            </div>

            <div>
              <Label htmlFor="email" className="text-xs sm:text-sm">E-posta</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="info@abcpet.com"
                disabled={isProcessing}
                className="h-10 mt-1"
              />
            </div>

            <div>
              <Label htmlFor="address" className="text-xs sm:text-sm">Adres</Label>
              <Input
                id="address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="İstanbul, Türkiye"
                disabled={isProcessing}
                className="h-10 mt-1"
              />
            </div>

            {/* Buttons */}
            <div className="flex gap-2 sm:gap-3 pt-3 sm:pt-4">
              <Button
                type="button"
                onClick={() => onOpenChange(false)}
                variant="outline"
                className="flex-1 h-10 sm:h-11 text-sm"
                disabled={isProcessing}
              >
                İptal
              </Button>
              <Button type="submit" className="flex-1 h-10 sm:h-11 text-sm" disabled={isProcessing}>
                {isProcessing ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    <span className="hidden sm:inline">{isEditMode ? "Güncelleniyor..." : "Ekleniyor..."}</span>
                    <span className="sm:hidden">{isEditMode ? "Gücelle..." : "Ekle..."}</span>
                  </>
                ) : isEditMode ? (
                  "Güncelle"
                ) : (
                  "Ekle"
                )}
              </Button>
            </div>
          </form>
        </div>
      </Card>
    </div>
  )
}
