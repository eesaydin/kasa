"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { useToast } from "@/hooks/use-toast"
import { addCustomer } from "@/hooks/use-customers"
import { Customer } from "@/types"

interface AddCustomerModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    onSuccess?: (customer: Customer) => void
}

export function AddCustomerModal({
    open,
    onOpenChange,
    onSuccess,
}: AddCustomerModalProps) {
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [formData, setFormData] = useState({
        name: "",
        phone: "",
    })

    const { toast } = useToast()

    const resetForm = () => {
        setFormData({
            name: "",
            phone: "",
        })
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()

        if (!formData.name || !formData.phone) {
            toast({
                title: "Hata",
                description: "Lütfen tüm zorunlu alanları doldurun",
                variant: "destructive",
            })
            return
        }

        setIsSubmitting(true)

        try {
            const customerData = {
                name: formData.name.trim(),
                phone: formData.phone.trim(),
                totalBalance: 0,
            }

            const newCustomerId = await addCustomer(customerData as any)

            toast({
                title: "Başarılı",
                description: "Müşteri eklendi",
            })

            if (onSuccess) {
                // Construct the customer object to return
                // Note: We don't have the full server timestamp yet, but that's okay for UI selection
                const newCustomer: Customer = {
                    id: newCustomerId,
                    ...customerData,
                    createdAt: new Date(), // Temporary date
                }
                onSuccess(newCustomer)
            }

            onOpenChange(false)
            resetForm()
        } catch (error: any) {
            console.error("Müşteri kaydetme hatası:", error)
            toast({
                title: "Hata",
                description: error.message || "Müşteri kaydedilemedi",
                variant: "destructive",
            })
        } finally {
            setIsSubmitting(false)
        }
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Yeni Müşteri Ekle</DialogTitle>
                    <DialogDescription>
                        Müşteri bilgilerini girin. * ile işaretli alanlar zorunludur.
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                        <Label htmlFor="name">Müşteri Adı *</Label>
                        <Input
                            id="name"
                            value={formData.name}
                            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                            placeholder="Ahmet Yılmaz"
                            required
                            autoFocus
                        />
                    </div>

                    <div>
                        <Label htmlFor="phone">Telefon *</Label>
                        <Input
                            id="phone"
                            value={formData.phone}
                            onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                            placeholder="05551234567"
                            required
                        />
                    </div>

                    <div className="flex gap-2 pt-4">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => onOpenChange(false)}
                            disabled={isSubmitting}
                            className="flex-1"
                        >
                            İptal
                        </Button>
                        <Button type="submit" disabled={isSubmitting} className="flex-1">
                            {isSubmitting ? (
                                <>
                                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                    Kaydediliyor...
                                </>
                            ) : (
                                "Ekle"
                            )}
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    )
}
