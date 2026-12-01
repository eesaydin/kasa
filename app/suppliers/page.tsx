"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Plus, Edit, DollarSign, Loader2, Users, FileEdit, Trash2, AlertCircle, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card } from "@/components/ui/card"
import { useSuppliersContext } from "@/contexts/suppliers-context"
import { useAuth } from "@/contexts/auth-context"
import { useToast } from "@/hooks/use-toast"
import { AddSupplierModal } from "@/components/add-supplier-modal"
import { SupplierPaymentModal } from "@/components/supplier-payment-modal"
import { ManualDebtModal } from "@/components/manual-debt-modal"
import { Supplier, ManualDebtType } from "@/types"
import { addManualDebtEntry, deleteSupplier } from "@/lib/firebase/suppliers"
import { useAppHeader } from "@/contexts/app-header-context"
import { formatCurrency } from "@/lib/utils/number-format"
import { searchSuppliers } from "@/lib/search"

export default function SuppliersPage() {
  const router = useRouter()
  const { user, userProfile } = useAuth()
  const { suppliers, loading } = useSuppliersContext()
  const { toast } = useToast()
  const { setHeaderButtons } = useAppHeader()

  const [showAddModal, setShowAddModal] = useState(false)
  const [showPaymentModal, setShowPaymentModal] = useState(false)
  const [showManualDebtModal, setShowManualDebtModal] = useState(false)
  const [selectedSupplier, setSelectedSupplier] = useState<Supplier | null>(null)
  const [searchQuery, setSearchQuery] = useState("")

  const isAdmin = userProfile?.role === "admin"

  // Handler functions
  const handleAddNew = () => {
    setSelectedSupplier(null)
    setShowAddModal(true)
  }

  const handleEditSupplier = (supplier: Supplier) => {
    setSelectedSupplier(supplier)
    setShowAddModal(true)
  }

  const handlePayment = (supplier: Supplier) => {
    setSelectedSupplier(supplier)
    setShowPaymentModal(true)
  }

  // Register header buttons
  useEffect(() => {
    setHeaderButtons([
      <Button
        key="add-supplier"
        onClick={handleAddNew}
        size="sm"
        className="bg-primary hover:bg-primary/90 h-8 sm:h-9 px-2 sm:px-3"
      >
        <Plus className="w-4 h-4 sm:mr-2" />
        <span className="hidden sm:inline">Yeni Tedarikçi</span>
      </Button>
    ])

    return () => setHeaderButtons([])
  }, [setHeaderButtons])

  // Admin değilse erişim engelle
  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <Card className="p-8 text-center">
          <p className="text-lg font-semibold text-foreground mb-2">Erişim Engellendi</p>
          <p className="text-muted-foreground mb-4">
            Tedarikçi yönetimi sadece admin kullanıcıları için erişilebilir
          </p>
          <Button onClick={() => router.push("/")}>Ana Sayfaya Dön</Button>
        </Card>
      </div>
    )
  }

  const handleManualDebt = (supplier: Supplier) => {
    setSelectedSupplier(supplier)
    setShowManualDebtModal(true)
  }

  const handleManualDebtSubmit = async (
    supplierId: string,
    amount: number,
    type: ManualDebtType,
    reason: string
  ) => {
    if (!user) {
      throw new Error("Kullanıcı bilgisi bulunamadı")
    }

    await addManualDebtEntry(supplierId, amount, type, reason, user.uid)
  }

  const handleDeleteSupplier = async (supplier: Supplier) => {
    if (supplier.totalBalance !== 0) {
      toast({
        title: "İşlem Başarısız",
        description: "Borcu olan tedarikçi silinemez. Önce borç kapatılmalı.",
        variant: "destructive",
      })
      return
    }

    const confirmed = window.confirm(
      `"${supplier.name}" tedarikçisini silmek istediğinizden emin misiniz? Bu işlem geri alınamaz.`
    )

    if (!confirmed) return
    if (!user) return

    try {
      await deleteSupplier(supplier.id, user.uid)
      toast({
        title: "Başarılı",
        description: `${supplier.name} başarıyla silindi`,
      })
    } catch (error: any) {
      toast({
        title: "Hata",
        description: error.message || "Tedarikçi silinemedi",
        variant: "destructive",
      })
    }
  }

  const filteredSuppliers = searchSuppliers(suppliers, searchQuery)

  const totalDebt = suppliers.reduce((sum, s) => sum + s.totalBalance, 0)

  return (
    <div className="min-h-screen bg-background p-4 sm:p-6 lg:p-8">
      <div className="w-full">
        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-4 mb-4 sm:mb-8">
          <Card className="p-3 sm:p-6 bg-card border border-border">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[10px] sm:text-sm text-muted-foreground mb-0.5 sm:mb-1">Toplam</p>
                <p className="text-lg sm:text-2xl font-bold text-foreground">{suppliers.length}</p>
                <p className="text-[10px] sm:text-xs text-muted-foreground">tedarikçi</p>
              </div>
              <Users className="w-5 h-5 sm:w-8 sm:h-8 text-primary" />
            </div>
          </Card>

          <Card className="p-3 sm:p-6 bg-card border border-border">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[10px] sm:text-sm text-muted-foreground mb-0.5 sm:mb-1">Borç</p>
                {loading ? (
                  <Loader2 className="h-5 w-5 sm:h-6 sm:w-6 animate-spin" />
                ) : (
                  <p className="text-lg sm:text-2xl font-bold text-destructive">
                    {formatCurrency(totalDebt, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                  </p>
                )}
              </div>
              <DollarSign className="w-5 h-5 sm:w-8 sm:h-8 text-destructive" />
            </div>
          </Card>

          <Card className="p-3 sm:p-6 bg-card border border-border col-span-2 sm:col-span-1">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[10px] sm:text-sm text-muted-foreground mb-0.5 sm:mb-1">Borçlu</p>
                <p className="text-lg sm:text-2xl font-bold text-foreground">
                  {suppliers.filter((s) => s.totalBalance > 0).length}
                </p>
                <p className="text-[10px] sm:text-xs text-muted-foreground">tedarikçi</p>
              </div>
              <AlertCircle className="w-5 h-5 sm:w-8 sm:h-8 text-primary" />
            </div>
          </Card>
        </div>

        {/* Search Bar */}
        <div className="relative mb-6">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground w-4 h-4" />
          <Input
            placeholder="Tedarikçi ara (isim, telefon, e-posta)..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10"
          />
        </div>

        {/* Suppliers Table */}
        {loading ? (
          <div className="flex justify-center p-8 sm:p-12">
            <Loader2 className="h-6 w-6 sm:h-8 sm:w-8 animate-spin text-primary" />
          </div>
        ) : suppliers.length === 0 ? (
          <Card className="p-8 sm:p-12 bg-card border border-border">
            <div className="text-center">
              <Users className="w-10 h-10 sm:w-12 sm:h-12 text-muted-foreground mx-auto mb-3 sm:mb-4" />
              <p className="text-base sm:text-lg font-semibold text-foreground mb-2">Henüz tedarikçi eklenmedi</p>
              <p className="text-xs sm:text-sm text-muted-foreground mb-4">
                İlk tedarikçinizi ekleyerek stok alımlarına başlayabilirsiniz
              </p>
              <Button onClick={handleAddNew} size="sm">
                <Plus className="w-4 h-4 mr-2" />
                İlk Tedarikçiyi Ekle
              </Button>
            </div>
          </Card>
        ) : (
          <>
            {/* Mobile Card View */}
            <div className="sm:hidden space-y-2">
              {filteredSuppliers.map((supplier) => (
                <Card
                  key={supplier.id}
                  className="p-3 bg-card border border-border"
                  onClick={() => router.push(`/suppliers/${supplier.id}`)}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-foreground text-sm truncate">{supplier.name}</p>
                      <p className="text-xs text-muted-foreground truncate">{supplier.phone}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`text-sm font-bold ${supplier.totalBalance > 0 ? "text-destructive" : "text-green-600"
                        }`}>
                        {formatCurrency(supplier.totalBalance, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                      </span>
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={(e) => { e.stopPropagation(); handlePayment(supplier); }}
                          disabled={supplier.totalBalance <= 0}
                          className="h-7 w-7 p-0"
                        >
                          <DollarSign className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={(e) => { e.stopPropagation(); handleEditSupplier(supplier); }}
                          className="h-7 w-7 p-0"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>
                </Card>
              ))}
            </div>

            {/* Desktop Table View */}
            <Card className="hidden sm:block bg-card border border-border overflow-hidden p-0 sm:p-0">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-muted border-b border-border">
                    <tr>
                      <th className="px-4 sm:px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase">
                        Tedarikçi
                      </th>
                      <th className="px-4 sm:px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase hidden md:table-cell">
                        Telefon
                      </th>
                      <th className="px-4 sm:px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase hidden lg:table-cell">
                        E-posta
                      </th>
                      <th className="px-4 sm:px-6 py-3 text-right text-xs font-medium text-muted-foreground uppercase">
                        Borç
                      </th>
                      <th className="px-4 sm:px-6 py-3 text-right text-xs font-medium text-muted-foreground uppercase">
                        İşlemler
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredSuppliers.map((supplier) => (
                      <tr key={supplier.id} className="hover:bg-muted/50 transition-colors">
                        <td className="px-4 sm:px-6 py-3 sm:py-4">
                          <Link href={`/suppliers/${supplier.id}`} className="hover:underline">
                            <p className="font-medium text-foreground cursor-pointer text-sm">{supplier.name}</p>
                          </Link>
                          {supplier.address && (
                            <p className="text-xs text-muted-foreground truncate max-w-[200px]">{supplier.address}</p>
                          )}
                        </td>
                        <td className="px-4 sm:px-6 py-3 sm:py-4 text-foreground text-sm hidden md:table-cell">{supplier.phone}</td>
                        <td className="px-4 sm:px-6 py-3 sm:py-4 text-muted-foreground text-sm hidden lg:table-cell">
                          {supplier.email || "-"}
                        </td>
                        <td className="px-4 sm:px-6 py-3 sm:py-4 text-right">
                          <span className={`font-semibold text-sm ${supplier.totalBalance > 0 ? "text-destructive" : "text-green-600"
                            }`}>
                            {formatCurrency(supplier.totalBalance)}
                          </span>
                        </td>
                        <td className="px-4 sm:px-6 py-3 sm:py-4">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleEditSupplier(supplier)}
                              title="Düzenle"
                              className="h-8 w-8 p-0"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleManualDebt(supplier)}
                              title="Manuel Borç"
                              className="h-8 w-8 p-0"
                            >
                              <FileEdit className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handlePayment(supplier)}
                              title="Ödeme Yap"
                              disabled={supplier.totalBalance <= 0}
                              className="h-8 w-8 p-0"
                            >
                              <DollarSign className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleDeleteSupplier(supplier)}
                              title="Sil"
                              disabled={supplier.totalBalance !== 0}
                              className="h-8 w-8 p-0 text-destructive hover:text-destructive hover:bg-destructive/10"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </>
        )}
      </div>

      {/* Modals */}
      <AddSupplierModal
        open={showAddModal}
        onOpenChange={setShowAddModal}
        supplier={selectedSupplier}
      />
      <SupplierPaymentModal
        open={showPaymentModal}
        onOpenChange={setShowPaymentModal}
        supplier={selectedSupplier}
      />
      <ManualDebtModal
        open={showManualDebtModal}
        onOpenChange={setShowManualDebtModal}
        supplier={selectedSupplier}
        onSubmit={handleManualDebtSubmit}
      />
    </div>
  )
}
