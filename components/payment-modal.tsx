import { useState, useEffect } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Loader2, Banknote, CreditCard, FileText, Plus } from "lucide-react"
import { Customer } from "@/types"
import { formatCurrency } from "@/lib/utils/number-format"
import { AddCustomerModal } from "@/components/add-customer-modal"
import { SearchableSelect } from "@/components/ui/searchable-select"

interface CartItem {
  productId: string
  productName: string
  unitPrice: number
  unitCost: number
  quantity: number
  stock: number
}

interface PaymentModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  cart: CartItem[]
  subtotal: number
  discount: number
  setDiscount: (value: number) => void
  selectedCustomerId: string | null
  setSelectedCustomerId: (id: string | null) => void
  customers: Customer[]
  customersLoading: boolean
  isProcessing: boolean
  onPayment: (paymentType: "cash" | "card" | "credit", receivedAmount?: number) => void
}

export function PaymentModal({
  open,
  onOpenChange,
  cart,
  subtotal,
  discount,
  setDiscount,
  selectedCustomerId,
  setSelectedCustomerId,
  customers,
  customersLoading,
  isProcessing,
  onPayment,
}: PaymentModalProps) {
  const [showAddCustomerModal, setShowAddCustomerModal] = useState(false)
  const [receivedAmount, setReceivedAmount] = useState<string>("")

  const total = Math.max(0, subtotal - discount)
  const parsedReceivedAmount = Number.parseFloat(receivedAmount)
  const normalizedReceivedAmount = Number.isFinite(parsedReceivedAmount)
    ? Math.min(Math.max(parsedReceivedAmount, 0), total)
    : 0
  const hasReceivedAmount = normalizedReceivedAmount > 0
  const selectedCustomer = selectedCustomerId
    ? customers.find((customer) => customer.id === selectedCustomerId) || null
    : null

  useEffect(() => {
    if (open && !selectedCustomerId) {
      setReceivedAmount(total > 0 ? total.toString() : "")
    }
  }, [open, total, selectedCustomerId])

  useEffect(() => {
    if (!open) return

    if (selectedCustomerId) {
      setReceivedAmount("")
      return
    }

    setReceivedAmount(total > 0 ? total.toString() : "")
  }, [selectedCustomerId, open])

  // Handle F-keys inside the modal
  useEffect(() => {
    if (!open) return

    const handleKeyDown = (e: KeyboardEvent) => {
      // Allow F-keys to trigger even if input is focused
      if (e.key === "F2") {
        e.preventDefault()
        if (isProcessing || cart.length === 0) return
        
        if (!selectedCustomerId) {
          handlePaymentClick("cash")
        } else {
          // If customer selected and amount > 0, cash refers to partial cash payment
          if (hasReceivedAmount) {
            handlePaymentClick("cash")
          }
        }
      } else if (e.key === "F3") {
        e.preventDefault()
        if (isProcessing || cart.length === 0) return
        
        if (!selectedCustomerId) {
          handlePaymentClick("card")
        } else {
          // If customer selected and amount > 0, card refers to partial card payment
          if (hasReceivedAmount) {
            handlePaymentClick("card")
          }
        }
      } else if (e.key === "F4") {
        e.preventDefault()
        if (isProcessing || cart.length === 0) return
        
        if (selectedCustomerId && !hasReceivedAmount) {
          handlePaymentClick("credit")
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [open, isProcessing, cart.length, selectedCustomerId, hasReceivedAmount, onPayment])

  const handlePaymentClick = (paymentType: "cash" | "card" | "credit") => {
    // For credit sales, validate customer selection
    if (paymentType === "credit" && !selectedCustomerId) {
      return // Button should be disabled, but extra safety
    }

    if (selectedCustomerId && paymentType !== "credit" && !hasReceivedAmount) {
      return
    }

    if (paymentType === "credit" && hasReceivedAmount) {
      return
    }

    // If partial payment (received < total) and customer selected, pass the received amount
    // If full payment or no customer, receivedAmount is ignored or treated as full
    if (selectedCustomerId && Number.isFinite(parsedReceivedAmount)) {
      onPayment(paymentType, normalizedReceivedAmount)
    } else {
      onPayment(paymentType)
    }
  }

  const handleAddCustomerSuccess = (newCustomer: Customer) => {
    setSelectedCustomerId(newCustomer.id)
  }

  const remainingDebt = Math.max(0, total - normalizedReceivedAmount)

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md w-[calc(100%-2rem)] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-lg sm:text-xl">Ödeme İşlemi</DialogTitle>
            <DialogDescription className="text-sm">
              {cart.length} ürün için ödeme bilgilerini girin
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="customer" className="text-xs sm:text-sm font-medium text-foreground mb-1.5 sm:mb-2 block">
                Müşteri Seç (Veresiye / Parçalı Ödeme)
              </Label>
              <div className="flex gap-2">
                <SearchableSelect
                  value={selectedCustomerId || undefined}
                  onValueChange={(value) => setSelectedCustomerId(value || null)}
                  options={customers.map((customer) => ({
                    value: customer.id,
                    label: `${customer.name} (${customer.phone || "Telefon yok"} • ₺${customer.totalBalance.toFixed(0)})`,
                    searchText: [customer.name, customer.phone, customer.totalBalance].filter(Boolean).join(" "),
                  }))}
                  placeholder="Müşteri seçin..."
                  searchPlaceholder="İsim veya telefon ara..."
                  emptyText={customersLoading ? "Müşteriler yükleniyor..." : "Müşteri bulunamadı"}
                  disabled={customersLoading || isProcessing}
                  className="bg-muted border-border flex-1"
                />
                <Button
                  size="icon"
                  variant="outline"
                  onClick={() => setShowAddCustomerModal(true)}
                  title="Yeni Müşteri Ekle"
                  className="shrink-0"
                >
                  <Plus className="w-4 h-4" />
                </Button>
              </div>
              {selectedCustomer && (
                <div className="flex items-center justify-between rounded-lg border bg-muted/40 px-3 py-2 text-xs">
                  <div>
                    <p className="font-medium text-foreground">{selectedCustomer.name}</p>
                    <p className="text-muted-foreground">Veresiye / parçalı ödeme aktif</p>
                  </div>
                  <div className="text-right">
                    <p className="text-muted-foreground">Mevcut bakiye</p>
                    <p className="font-semibold text-foreground">{formatCurrency(selectedCustomer.totalBalance)}</p>
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-lg border bg-muted/30 p-3 sm:p-4 space-y-3">
              <div>
                <Label htmlFor="discount" className="text-xs sm:text-sm font-medium text-foreground mb-1.5 sm:mb-2 block">
                İndirim / Kampanya
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="discount"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    max={subtotal}
                    step="0.01"
                    value={discount}
                    onChange={(e) => setDiscount(parseFloat(e.target.value) || 0)}
                    placeholder="0.00"
                    className="flex-1 bg-background border-border h-10 sm:h-11 text-base"
                    disabled={isProcessing || cart.length === 0}
                  />
                  <span className="text-sm text-muted-foreground">₺</span>
                </div>
              </div>

              {selectedCustomerId && (
                <div className="bg-blue-50/50 dark:bg-blue-950/20 p-2.5 sm:p-3 rounded-lg border border-blue-100 dark:border-blue-900/50 space-y-2.5">
                  <div>
                    <Label htmlFor="receivedAmount" className="text-xs sm:text-sm font-medium text-foreground mb-1.5 sm:mb-2 block">
                      Tahsil Edilen Tutar
                    </Label>
                    <div className="flex items-center gap-2">
                      <Input
                        id="receivedAmount"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        max={total}
                        step="0.01"
                        value={receivedAmount}
                        onChange={(e) => setReceivedAmount(e.target.value)}
                        placeholder="0.00"
                        className="flex-1 bg-background border-border font-semibold h-10 sm:h-11 text-base"
                        disabled={isProcessing}
                      />
                      <span className="text-sm text-muted-foreground">₺</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-md bg-background/80 border px-3 py-2">
                      <p className="text-muted-foreground">Tahsilat</p>
                      <p className="font-semibold text-foreground">{formatCurrency(normalizedReceivedAmount)}</p>
                    </div>
                    <div className="rounded-md bg-background/80 border px-3 py-2">
                      <p className="text-muted-foreground">Kalan Veresiye</p>
                      <p className={`font-semibold ${remainingDebt > 0 ? "text-red-600 dark:text-red-400" : "text-emerald-600"}`}>
                        {formatCurrency(remainingDebt)}
                      </p>
                    </div>
                  </div>

                  {!hasReceivedAmount && (
                    <p className="text-xs text-muted-foreground">
                      Tutar girmezseniz satış tamamen veresiye kaydedilir.
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="p-3 sm:p-4 rounded-lg border bg-muted/50 space-y-1.5 sm:space-y-2">
              <div className="flex justify-between text-xs sm:text-sm">
                <span className="text-muted-foreground">Ara Toplam</span>
                <span className="font-medium">{formatCurrency(subtotal)}</span>
              </div>

              {discount > 0 && (
                <div className="flex justify-between text-xs sm:text-sm">
                  <span className="text-muted-foreground">İndirim</span>
                  <span className="font-medium text-destructive">-{formatCurrency(discount)}</span>
                </div>
              )}

              {discount > 0 && <div className="border-t border-border/60" />}

              <div className="flex justify-between items-center pt-0.5 sm:pt-1">
                <span className="font-semibold text-sm sm:text-base">TOPLAM</span>
                <span className="text-xl sm:text-2xl font-bold text-primary">{formatCurrency(total)}</span>
              </div>
            </div>

            <div className="space-y-2 pt-1 sm:pt-2">
              <p className="text-xs sm:text-sm font-medium text-foreground">
                {!selectedCustomerId ? "Ödeme Yöntemi" : "Veresiye Tahsilat Yöntemi"}
              </p>
              {!selectedCustomerId ? (
                <>
                  <Button
                    onClick={() => handlePaymentClick("cash")}
                    disabled={cart.length === 0 || isProcessing}
                    size="lg"
                    className="w-full h-12 sm:h-14 text-sm sm:text-base bg-primary hover:bg-primary/90 touch-manipulation active:scale-[0.98] transition-transform"
                  >
                    {isProcessing ? (
                      <>
                        <Loader2 className="w-4 h-4 sm:w-5 sm:h-5 mr-2 animate-spin" />
                        İşleniyor...
                      </>
                    ) : (
                      <>
                        <Banknote className="w-4 h-4 sm:w-5 sm:h-5 mr-2" />
                        Nakit İle Öde
                        <span className="ml-auto text-[10px] sm:text-xs opacity-70">F2</span>
                      </>
                    )}
                  </Button>

                  <Button
                    onClick={() => handlePaymentClick("card")}
                    disabled={cart.length === 0 || isProcessing}
                    variant="outline"
                    size="lg"
                    className="w-full h-12 sm:h-14 text-sm sm:text-base border-border touch-manipulation active:scale-[0.98] transition-transform"
                  >
                    <CreditCard className="w-4 h-4 sm:w-5 sm:h-5 mr-2" />
                    Kart İle Öde
                    <span className="ml-auto text-[10px] sm:text-xs opacity-70">F3</span>
                  </Button>
                </>
              ) : (
                <div className="bg-muted/50 p-3 sm:p-4 rounded-lg border border-border">
                  <h4 className="text-sm sm:text-base font-semibold mb-1 text-foreground flex items-center">
                    <FileText className="w-4 h-4 mr-2" />
                    Veresiye İşlemleri
                  </h4>
                  <p className="text-xs text-muted-foreground mb-3">
                    Tutar boşsa tamamı veresiye, tutar girilirse seçtiğiniz yöntemle kısmi tahsilat yapılır.
                  </p>

                  <div className="space-y-3">
                    <Button
                      onClick={() => handlePaymentClick("credit")}
                      disabled={cart.length === 0 || isProcessing || hasReceivedAmount}
                      variant="outline"
                      size="lg"
                      className="w-full h-12 sm:h-14 text-sm sm:text-base bg-background border-border touch-manipulation active:scale-[0.98] transition-transform"
                    >
                      <FileText className="w-4 h-4 sm:w-5 sm:h-5 mr-2" />
                      Tamamı Veresiye
                      {!hasReceivedAmount && (
                        <span className="ml-auto text-[10px] sm:text-xs opacity-70">F4</span>
                      )}
                    </Button>

                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        onClick={() => handlePaymentClick("cash")}
                        disabled={cart.length === 0 || isProcessing || !hasReceivedAmount}
                        size="sm"
                        className="h-11 sm:h-12 text-xs sm:text-sm bg-primary hover:bg-primary/90"
                      >
                        <Banknote className="w-4 h-4 mr-1.5" />
                        Nakit
                      </Button>
                      <Button
                        onClick={() => handlePaymentClick("card")}
                        disabled={cart.length === 0 || isProcessing || !hasReceivedAmount}
                        variant="outline"
                        size="sm"
                        className="h-11 sm:h-12 text-xs sm:text-sm border-border"
                      >
                        <CreditCard className="w-4 h-4 mr-1.5" />
                        Kart
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {!selectedCustomerId && (
              <p className="text-xs text-muted-foreground text-center">
                Veresiye veya parçalı ödeme için yukarıdan müşteri seçin
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <AddCustomerModal
        open={showAddCustomerModal}
        onOpenChange={setShowAddCustomerModal}
        onSuccess={handleAddCustomerSuccess}
      />
    </>
  )
}
