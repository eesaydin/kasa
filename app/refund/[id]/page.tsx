"use client"

import { useState, useEffect, useMemo } from "react"
import { useRouter, useParams } from "next/navigation"
import { format } from "date-fns"
import { tr } from "date-fns/locale"
import { ProductPreview } from "@/components/image-preview"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
    Loader2,
    AlertTriangle,
    ChevronRight,
    RotateCcw,
    Pencil,
    Store,
    Globe,
    CreditCard,
    Banknote,
    Receipt,
    Copy,
    Check,
    Clock,
    CircleCheck,
    CircleX,
    Package,
    Wallet,
} from "lucide-react"
import { useRefundActions, useSale } from "@/hooks/use-refunds"
import { useToast } from "@/hooks/use-toast"
import { RefundItem } from "@/lib/firebase/refunds"
import { Textarea } from "@/components/ui/textarea"
import { useAuth } from "@/contexts/auth-context"
import { EditSaleModal } from "@/components/edit-sale-modal"
import { Sale, Product, CustomerPayment, CustomerPaymentMethod, SaleChannel } from "@/types"
import { formatCurrency } from "@/lib/utils/number-format"
import { OnlineSaleMark } from "@/components/online-orders/online-sale-mark"
import { PLATFORMS, type OnlinePlatform } from "@/lib/online-orders/platforms"
import { getChannelLabel, getCommissionPercentage } from "@/lib/utils/commission"
import { collection, getDocs, query, where, documentId, orderBy, onSnapshot } from "firebase/firestore"
import { db } from "@/lib/firebase/config"
import { Checkbox } from "@/components/ui/checkbox"
import { addCustomerPayment } from "@/hooks/use-customers"

type RefundTimelineEntry = {
    id: string
    refundedAt: Date
    totalAmount: number
    reason?: string
    itemCount: number
}

function getCustomerPaymentMethodLabel(method?: CustomerPaymentMethod | null) {
    if (method === "cash") return "Nakit"
    if (method === "card") return "Kart"
    if (method === "eft") return "Havale / EFT"
    return "Bilinmeyen"
}

export default function SaleDetailPage() {
    const router = useRouter()
    const params = useParams()
    const saleId = params.id as string

    const { sale, loading: saleLoading, error: saleError } = useSale(saleId)
    const { processRefund, isProcessing } = useRefundActions()
    const { toast } = useToast()
    const { user, loading: authLoading } = useAuth()

    const [showRefundMode, setShowRefundMode] = useState(false)
    const [selectedItems, setSelectedItems] = useState<Set<number>>(new Set())
    const [reason, setReason] = useState("")
    const [showEditModal, setShowEditModal] = useState(false)
    const [saleProducts, setSaleProducts] = useState<Record<string, Product>>({})
    const [copiedId, setCopiedId] = useState(false)

    // Payment tracking state
    const [salePayments, setSalePayments] = useState<CustomerPayment[]>([])
    const [refundEntries, setRefundEntries] = useState<RefundTimelineEntry[]>([])
    const [paymentsLoading, setPaymentsLoading] = useState(false)
    const [showPaymentForm, setShowPaymentForm] = useState(false)
    const [paymentAmount, setPaymentAmount] = useState("")
    const [paymentMethod, setPaymentMethod] = useState<CustomerPaymentMethod>("cash")
    const [isPaymentProcessing, setIsPaymentProcessing] = useState(false)

    const saleForEdit = useMemo(() => {
        if (!sale) return null
        return {
            id: sale.id,
            items: sale.items,
            totalAmount: sale.totalAmount,
            paymentType: sale.paymentType,
            customerId: sale.customerId || null,
            customerName: sale.customerName,
            status: sale.refunded ? "refunded" : "completed",
            timestamp: sale.createdAt,
            userId: "",
            channel: sale.channel as any,
            channelNote: sale.channelNote,
            discount: sale.discount,
            refunded: sale.refunded,
        } as Sale
    }, [sale])

    useEffect(() => {
        if (!authLoading && !user) {
            router.push("/login")
        }
    }, [user, authLoading, router])

    useEffect(() => {
        if (!sale || !sale.items || sale.items.length === 0) {
            setSaleProducts({})
            return
        }
        const fetchSaleProducts = async () => {
            try {
                const productIds = sale.items.map(item => item.productId)
                const chunks: string[][] = []
                for (let i = 0; i < productIds.length; i += 10) {
                    chunks.push(productIds.slice(i, i + 10))
                }
                const allProducts: Record<string, Product> = {}
                for (const chunk of chunks) {
                    const productsQuery = query(
                        collection(db, "products"),
                        where(documentId(), "in", chunk)
                    )
                    const snapshot = await getDocs(productsQuery)
                    snapshot.forEach(doc => {
                        allProducts[doc.id] = { ...(doc.data() as Product), id: doc.id }
                    })
                }
                setSaleProducts(allProducts)
            } catch (error) {
                console.error("Error fetching product images:", error)
            }
        }
        fetchSaleProducts()
    }, [sale])

    // Fetch payments linked to this sale
    useEffect(() => {
        if (!saleId || !sale || sale.paymentType !== "credit") {
            setSalePayments([])
            return
        }

        setPaymentsLoading(true)
        const q = query(
            collection(db, "customer_payments"),
            where("saleId", "==", saleId),
            orderBy("timestamp", "desc")
        )

        const unsubscribe = onSnapshot(q, (snapshot) => {
            const payments = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data(),
                timestamp: doc.data().timestamp?.toDate?.() || new Date(),
            })) as CustomerPayment[]
            setSalePayments(payments)
            setPaymentsLoading(false)
        }, (err) => {
            console.error("Error fetching sale payments:", err)
            setPaymentsLoading(false)
        })

        return () => unsubscribe()
    }, [saleId, sale])

    useEffect(() => {
        if (!saleId) {
            setRefundEntries([])
            return
        }

        const q = query(
            collection(db, "refunds"),
            where("saleId", "==", saleId)
        )

        const unsubscribe = onSnapshot(q, (snapshot) => {
            const refunds = snapshot.docs
                .map((doc) => {
                    const data = doc.data()
                    return {
                        id: doc.id,
                        refundedAt: data.refundedAt?.toDate?.() || new Date(),
                        totalAmount: data.totalAmount || 0,
                        reason: data.reason || undefined,
                        itemCount: Array.isArray(data.items) ? data.items.length : 0,
                    }
                })
                .sort((a, b) => b.refundedAt.getTime() - a.refundedAt.getTime())

            setRefundEntries(refunds)
        }, (err) => {
            console.error("Error fetching refunds for sale:", err)
        })

        return () => unsubscribe()
    }, [saleId])

    // Payment calculations
    const paidAmount = sale?.paidAmount || salePayments.reduce((sum: number, p: any) => sum + (p.amount || 0), 0)
    const remainingAmount = sale ? Math.max(0, sale.totalAmount - paidAmount) : 0
    const paymentProgress = sale ? Math.min(100, (paidAmount / sale.totalAmount) * 100) : 0
    const isFullyPaid = remainingAmount <= 0
    const paymentTypeLabel = sale?.paymentType === "cash" ? "Nakit" : sale?.paymentType === "card" ? "Kart" : "Veresiye"

    const saleActivities = useMemo(() => {
        if (!sale) return []

        const activities: Array<{
            id: string
            title: string
            description: string
            timestamp: Date
            amount?: number
            tone: "neutral" | "success" | "warning" | "danger"
        }> = [
            {
                id: `sale-${sale.id}`,
                title: sale.paymentType === "credit" ? "Veresiye satış oluşturuldu" : "Satış tamamlandı",
                description: `${sale.items.length} kalem • ${paymentTypeLabel}`,
                timestamp: sale.createdAt,
                amount: sale.totalAmount,
                tone: "warning",
            },
        ]

        salePayments.forEach((payment) => {
            const paymentTimestamp = payment.timestamp instanceof Date
                ? payment.timestamp
                : payment.timestamp?.toDate?.() || new Date()

            activities.push({
                id: `payment-${payment.id}`,
                title: "Tahsilat alındı",
                description: payment.description || getCustomerPaymentMethodLabel(payment.paymentMethod),
                timestamp: paymentTimestamp,
                amount: payment.amount,
                tone: "success",
            })
        })

        refundEntries.forEach((refund) => {
            activities.push({
                id: `refund-${refund.id}`,
                title: "İade işlendi",
                description: refund.reason || `${refund.itemCount} ürün iade edildi`,
                timestamp: refund.refundedAt,
                amount: refund.totalAmount,
                tone: "danger",
            })
        })

        return activities.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())
    }, [sale, salePayments, refundEntries, paymentTypeLabel])

    const handleMakePayment = async () => {
        if (!sale || !sale.customerId || !user) return
        const amount = parseFloat(paymentAmount)
        if (!amount || amount <= 0) {
            toast({ title: "Hata", description: "Geçerli bir tutar girin", variant: "destructive" })
            return
        }
        if (amount > remainingAmount) {
            toast({ title: "Hata", description: "Tutar kalan borçtan fazla olamaz", variant: "destructive" })
            return
        }

        setIsPaymentProcessing(true)
        try {
            await addCustomerPayment(sale.customerId, amount, paymentMethod, user.uid, saleId)
            toast({
                title: "Tahsilat Başarılı",
                description: `${formatCurrency(amount)} tahsilat kaydedildi.`,
            })
            setPaymentAmount("")
            setShowPaymentForm(false)
        } catch (error: any) {
            toast({ title: "Hata", description: error.message || "Tahsilat kaydedilemedi", variant: "destructive" })
        } finally {
            setIsPaymentProcessing(false)
        }
    }

    const copyToClipboard = async (text: string) => {
        try {
            await navigator.clipboard.writeText(text)
            setCopiedId(true)
            setTimeout(() => setCopiedId(false), 2000)
        } catch { }
    }

    const toggleItem = (index: number) => {
        const newSelected = new Set(selectedItems)
        if (newSelected.has(index)) {
            newSelected.delete(index)
        } else {
            newSelected.add(index)
        }
        setSelectedItems(newSelected)
    }

    const selectAllItems = () => {
        if (!sale) return
        setSelectedItems(new Set(sale.items.map((_, i) => i)))
    }

    const deselectAllItems = () => {
        setSelectedItems(new Set())
    }

    const calculateRefundTotal = () => {
        if (!sale) return 0
        const selectedSubtotal = Array.from(selectedItems).reduce((sum, index) => {
            const item = sale.items[index]
            return sum + (item?.subtotal || 0)
        }, 0)
        if (sale.discount && sale.discount > 0) {
            const totalSubtotal = sale.items.reduce((sum, item) => sum + item.subtotal, 0)
            const ratio = selectedSubtotal / totalSubtotal
            return selectedSubtotal - (sale.discount * ratio)
        }
        return selectedSubtotal
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!sale) return
        if (selectedItems.size === 0) {
            toast({ title: "Hata", description: "En az bir ürün seçmelisiniz", variant: "destructive" })
            return
        }
        const totalSubtotal = sale.items.reduce((sum, item) => sum + item.subtotal, 0)
        const refundItems: RefundItem[] = Array.from(selectedItems).map((index) => {
            const item = sale.items[index]
            let itemTotal = item.subtotal
            if (sale.discount && sale.discount > 0) {
                const itemRatio = item.subtotal / totalSubtotal
                itemTotal = item.subtotal - (sale.discount * itemRatio)
            }
            return {
                productId: item.productId,
                productName: item.productName,
                quantity: item.quantity,
                unitPrice: item.unitPrice,
                unitCost: item.unitCost,
                total: itemTotal,
            }
        })
        try {
            await processRefund(sale.id, refundItems, reason.trim() || undefined)
            toast({
                title: "İade Başarılı",
                description: `${refundItems.length} ürün iade edildi. Toplam: ${formatCurrency(calculateRefundTotal())}`,
            })
            router.push("/refund")
        } catch (error: any) {
            toast({
                title: "Hata",
                description: error.message || "İade işlemi başarısız",
                variant: "destructive",
            })
        }
    }

    const handleEditSale = () => {
        if (!sale) return
        if (sale.refunded) {
            toast({ title: "Uyarı", description: "İade edilmiş satışlar düzenlenemez", variant: "destructive" })
            return
        }
        setShowEditModal(true)
    }

    const getChannelLabelFormatted = () => {
        if (!sale) return ""
        const currentChannel = (sale.channel as SaleChannel) || "pos"
        const label = getChannelLabel(currentChannel, sale.channelNote)
        if (currentChannel !== "pos") {
            // Otomatik gelen siparişte onaylanan gerçek kesinti, diğerlerinde kanalın varsayılan oranı
            const commission = sale.commissionRate != null && sale.id.startsWith(`${PLATFORMS[currentChannel as OnlinePlatform]?.idPrefix}_`)
                ? String(Number((sale.commissionRate * 100).toFixed(2))).replace(".", ",")
                : getCommissionPercentage(currentChannel)
            return `${label} (%${commission})`
        }
        return label
    }

    if (authLoading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-[#F9FAFB]">
                <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
            </div>
        )
    }

    if (!user) return null

    const refundTotal = calculateRefundTotal()

    return (
        <div className="min-h-screen bg-[#F9FAFB] text-zinc-900 font-sans">
            <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">

                {/* Breadcrumb */}
                <div className="flex items-center gap-1.5 mb-6">
                    <button
                        onClick={() => router.push("/refund")}
                        className="text-[13px] font-medium text-blue-600 hover:text-blue-700 transition-colors"
                    >
                        Satışlar
                    </button>
                    <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />
                    <span className="text-[13px] text-zinc-500 font-mono">
                        {saleId ? `${saleId.substring(0, 8)}...` : ""}
                    </span>
                </div>

                {saleLoading ? (
                    <div className="flex justify-center py-20">
                        <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
                    </div>
                ) : saleError ? (
                    <div className="max-w-md mx-auto py-20 text-center">
                        <AlertTriangle className="w-8 h-8 text-red-500 mx-auto mb-3" />
                        <p className="text-[15px] font-medium text-zinc-900 mb-1">Satış Bulunamadı</p>
                        <p className="text-[13px] text-zinc-500 mb-4">{saleError}</p>
                        <Button
                            onClick={() => router.push("/refund")}
                            variant="outline"
                            className="h-9 text-[13px] bg-white border-zinc-200 rounded-lg"
                        >
                            Satışlara Dön
                        </Button>
                    </div>
                ) : sale ? (
                    <>
                        {/* Header — Amount + Status + Actions */}
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-2">
                            <div>
                                <div className="flex items-center gap-3">
                                    <h1 className="text-[28px] sm:text-[32px] font-semibold text-zinc-900 tracking-tight leading-tight tabular-nums">
                                        {formatCurrency(sale.totalAmount)}
                                    </h1>
                                    {sale.refunded ? (
                                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-medium bg-red-50 text-red-700 rounded-full border border-red-200">
                                            <CircleX className="w-3 h-3" />
                                            İade Edildi
                                        </span>
                                    ) : (
                                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-medium bg-emerald-50 text-emerald-700 rounded-full border border-emerald-200">
                                            <CircleCheck className="w-3 h-3" />
                                            Başarılı
                                        </span>
                                    )}
                                </div>
                                {sale.customerName && (
                                    <p className="text-[14px] text-zinc-500 mt-1">{sale.customerName}</p>
                                )}
                            </div>

                            <div className="flex items-center gap-2">
                                {!sale.refunded && (
                                    <>
                                        <Button
                                            onClick={handleEditSale}
                                            variant="outline"
                                            size="sm"
                                            className="h-9 gap-2 text-[13px] font-medium bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-50 shadow-sm rounded-lg"
                                        >
                                            <Pencil className="w-3.5 h-3.5" />
                                            Düzenle
                                        </Button>
                                        <Button
                                            onClick={() => setShowRefundMode(!showRefundMode)}
                                            variant="outline"
                                            size="sm"
                                            className={`h-9 gap-2 text-[13px] font-medium shadow-sm rounded-lg ${showRefundMode
                                                ? "bg-zinc-900 text-white hover:bg-zinc-800 border-zinc-900"
                                                : "bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-50"
                                                }`}
                                        >
                                            <RotateCcw className="w-3.5 h-3.5" />
                                            İade Et
                                        </Button>
                                    </>
                                )}
                            </div>
                        </div>

                        {/* Refund Alert */}
                        {sale.refunded && (
                            <div className="flex items-center gap-2 py-3 text-[13px] text-red-600">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                <span>Bu satış iade edilmiştir. Stoklar geri eklenmiştir.</span>
                            </div>
                        )}

                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-0 lg:gap-16 mt-6">
                            {/* Left Column */}
                            <div className="lg:col-span-2">

                                {/* Timeline */}
                                <section className="pb-8">
                                    <h2 className="text-[15px] font-semibold text-zinc-900 mb-5">İşlem Geçmişi</h2>
                                    <div className="relative">
                                        {/* Vertical line — centered on circles (circle=22px wide, center=11px) */}
                                        <div className="absolute left-[10.5px] top-0 bottom-0 w-px bg-zinc-200" />
                                        <div className="space-y-5">
                                            {sale.refunded && (
                                                <div className="relative flex gap-4 items-start">
                                                    <div className="relative z-10 w-[22px] h-[22px] rounded-full bg-red-100 border-2 border-red-300 flex items-center justify-center flex-shrink-0">
                                                        <CircleX className="w-3 h-3 text-red-600" />
                                                    </div>
                                                    <div className="pt-px">
                                                        <p className="text-[14px] font-medium text-zinc-900">Satış iade edildi</p>
                                                        <p className="text-[13px] text-zinc-500 mt-0.5">Tüm ürünler iade edildi ve stoklar güncellendi</p>
                                                    </div>
                                                </div>
                                            )}
                                            <div className="relative flex gap-4 items-start">
                                                <div className="relative z-10 w-[22px] h-[22px] rounded-full bg-emerald-100 border-2 border-emerald-300 flex items-center justify-center flex-shrink-0">
                                                    <CircleCheck className="w-3 h-3 text-emerald-600" />
                                                </div>
                                                <div className="pt-px">
                                                    <p className="text-[14px] font-medium text-zinc-900">Satış tamamlandı</p>
                                                    <p className="text-[13px] text-zinc-500 mt-0.5">
                                                        {format(sale.createdAt, "d MMM yyyy, HH:mm", { locale: tr })}
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="relative flex gap-4 items-start">
                                                <div className="relative z-10 w-[22px] h-[22px] rounded-full bg-zinc-100 border-2 border-zinc-300 flex items-center justify-center flex-shrink-0">
                                                    <Clock className="w-3 h-3 text-zinc-500" />
                                                </div>
                                                <div className="pt-px">
                                                    <p className="text-[14px] font-medium text-zinc-900">Satış oluşturuldu</p>
                                                    <p className="text-[13px] text-zinc-500 mt-0.5">
                                                        {format(sale.createdAt, "d MMM yyyy, HH:mm", { locale: tr })}
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </section>

                                <hr className="border-zinc-200" />

                                {/* Products */}
                                <section className="py-8">
                                    <h2 className="text-[15px] font-semibold text-zinc-900 mb-4">Ürünler</h2>
                                    <div className="divide-y divide-zinc-100">
                                        {sale.items.map((item, index) => (
                                            <div
                                                key={index}
                                                className={`flex items-center gap-4 py-4 transition-colors
                          ${showRefundMode ? "cursor-pointer hover:bg-blue-50/40 -mx-3 px-3 rounded-lg" : ""}
                          ${showRefundMode && selectedItems.has(index) ? "bg-blue-50/60 -mx-3 px-3 rounded-lg" : ""}
                        `}
                                                onClick={() => showRefundMode && !sale.refunded && !isProcessing && toggleItem(index)}
                                            >
                                                {showRefundMode && (
                                                    <Checkbox
                                                        checked={selectedItems.has(index)}
                                                        onCheckedChange={() => toggleItem(index)}
                                                        disabled={sale.refunded || isProcessing}
                                                        className="rounded"
                                                    />
                                                )}
                                                <ProductPreview product={saleProducts[item.productId]}>
                                                    <div className="flex min-w-0 flex-1 items-center gap-4">
                                                        <div className="w-10 h-10 rounded-lg overflow-hidden bg-zinc-100 border border-zinc-200 flex-shrink-0">
                                                            {saleProducts[item.productId]?.imageUrl ? (
                                                                <img
                                                                    src={saleProducts[item.productId].imageUrl!}
                                                                    alt={item.productName}
                                                                    className="w-full h-full object-cover"
                                                                    referrerPolicy="no-referrer"
                                                                />
                                                            ) : (
                                                                <div className="w-full h-full flex items-center justify-center">
                                                                    <Package className="w-4 h-4 text-zinc-300" />
                                                                </div>
                                                            )}
                                                        </div>
                                                        <div className="flex-1 min-w-0">
                                                            <p className="text-[14px] font-medium text-zinc-900 truncate">{item.productName}</p>
                                                            <p className="text-[12px] text-zinc-500 mt-0.5">
                                                                {item.quantity} adet × {formatCurrency(item.unitPrice)}
                                                            </p>
                                                        </div>
                                                    </div>
                                                </ProductPreview>
                                                <span className="text-[14px] font-semibold text-zinc-900 tabular-nums flex-shrink-0">
                                                    {formatCurrency(item.subtotal)}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </section>

                                {/* Refund Form */}
                                {showRefundMode && !sale.refunded && (
                                    <>
                                        <hr className="border-zinc-200" />
                                        <section className="py-8">
                                            <form onSubmit={handleSubmit} className="space-y-6">
                                                <div className="flex items-center justify-between">
                                                    <p className="text-[13px] text-zinc-500">
                                                        {selectedItems.size} / {sale.items.length} ürün seçili
                                                    </p>
                                                    <div className="flex gap-2">
                                                        <button type="button" onClick={selectAllItems}
                                                            className="text-[12px] font-medium text-blue-600 hover:text-blue-700 transition-colors">
                                                            Tümünü Seç
                                                        </button>
                                                        <span className="text-zinc-300">·</span>
                                                        <button type="button" onClick={deselectAllItems}
                                                            className="text-[12px] font-medium text-zinc-500 hover:text-zinc-700 transition-colors">
                                                            Temizle
                                                        </button>
                                                    </div>
                                                </div>

                                                <div>
                                                    <Label htmlFor="reason" className="text-[13px] font-medium text-zinc-700">İade Nedeni (Opsiyonel)</Label>
                                                    <Textarea
                                                        id="reason"
                                                        value={reason}
                                                        onChange={(e) => setReason(e.target.value)}
                                                        placeholder="İade nedenini yazın..."
                                                        disabled={isProcessing}
                                                        rows={2}
                                                        className="mt-2 text-[14px] border-zinc-200 bg-white"
                                                    />
                                                </div>

                                                {selectedItems.size > 0 && (
                                                    <div className="flex items-center justify-between py-4 border-y border-zinc-200">
                                                        <div>
                                                            <p className="text-[12px] text-zinc-500 uppercase tracking-wider">İade Edilecek</p>
                                                            <p className="text-[14px] font-medium text-zinc-900 mt-0.5">{selectedItems.size} ürün</p>
                                                        </div>
                                                        <div className="text-right">
                                                            <p className="text-[12px] text-zinc-500 uppercase tracking-wider">Toplam İade</p>
                                                            <p className="text-[22px] font-semibold text-zinc-900 mt-0.5 tabular-nums">{formatCurrency(refundTotal)}</p>
                                                        </div>
                                                    </div>
                                                )}

                                                <p className="text-[12px] text-zinc-500">
                                                    {sale.paymentType === "credit"
                                                        ? "Müşteri bakiyesi düzeltilecek ve stok geri eklenecektir."
                                                        : "Stok geri eklenecektir. Nakit/kart iadesi manuel yapılmalıdır."}
                                                </p>

                                                <div className="flex gap-3">
                                                    <Button
                                                        type="button"
                                                        onClick={() => { setShowRefundMode(false); setSelectedItems(new Set()); setReason("") }}
                                                        variant="outline"
                                                        className="flex-1 h-10 text-[14px] font-medium bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-50 rounded-lg"
                                                        disabled={isProcessing}
                                                    >
                                                        İptal
                                                    </Button>
                                                    <Button
                                                        type="submit"
                                                        className="flex-1 h-10 text-[14px] font-medium bg-zinc-900 text-white hover:bg-zinc-800 rounded-lg"
                                                        disabled={isProcessing || selectedItems.size === 0}
                                                    >
                                                        {isProcessing ? (
                                                            <>
                                                                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                                                İşleniyor...
                                                            </>
                                                        ) : (
                                                            `İadeyi Onayla (${formatCurrency(refundTotal)})`
                                                        )}
                                                    </Button>
                                                </div>
                                            </form>
                                        </section>
                                    </>
                                )}
                            </div>

                            {/* Right Column — Details (no cards, just labeled fields) */}
                            <div className="lg:border-l lg:border-zinc-200 lg:pl-10 mt-8 lg:mt-0 border-t border-zinc-200 pt-8 lg:border-t-0 lg:pt-0 space-y-7">

                                {/* Details */}
                                <h3 className="text-[15px] font-semibold text-zinc-900">Detaylar</h3>

                                <div>
                                    <p className="text-[12px] font-medium text-zinc-500 uppercase tracking-wider mb-1">Satış ID</p>
                                    <div className="flex items-center gap-2">
                                        <p className="text-[13px] font-mono text-zinc-700 break-all">{sale.id}</p>
                                        <button
                                            onClick={() => copyToClipboard(sale.id)}
                                            className="flex-shrink-0 w-6 h-6 flex items-center justify-center rounded hover:bg-zinc-100 transition-colors"
                                            title="Kopyala"
                                        >
                                            {copiedId ? (
                                                <Check className="w-3 h-3 text-emerald-500" />
                                            ) : (
                                                <Copy className="w-3 h-3 text-zinc-400" />
                                            )}
                                        </button>
                                    </div>
                                </div>

                                <div>
                                    <p className="text-[12px] font-medium text-zinc-500 uppercase tracking-wider mb-1">Ödeme Yöntemi</p>
                                    <div className="flex items-center gap-2">
                                        {sale.paymentType === "card" && <CreditCard className="w-4 h-4 text-zinc-500" />}
                                        {sale.paymentType === "cash" && <Banknote className="w-4 h-4 text-zinc-500" />}
                                        {sale.paymentType === "credit" && <Receipt className="w-4 h-4 text-zinc-500" />}
                                        <span className="text-[14px] text-zinc-900">
                                            {sale.paymentType === "cash" ? "Nakit" : sale.paymentType === "card" ? "Kart" : "Veresiye"}
                                        </span>
                                    </div>
                                </div>

                                <div>
                                    <p className="text-[12px] font-medium text-zinc-500 uppercase tracking-wider mb-1">Satış Kanalı</p>
                                    <div className="flex items-center gap-2">
                                        {(!sale.channel || sale.channel === "pos") ? (
                                            <Store className="w-4 h-4 text-zinc-500" />
                                        ) : (
                                            <Globe className="w-4 h-4 text-blue-500" />
                                        )}
                                        <span className="text-[14px] text-zinc-900">{getChannelLabelFormatted()}</span>
                                        <OnlineSaleMark orderNumber={sale.onlineOrderNumber} />
                                    </div>
                                    {sale.onlineOrderNumber && (
                                        <p className="mt-1 text-[12px] text-zinc-500">Sipariş <span className="font-mono">{sale.onlineOrderNumber}</span></p>
                                    )}
                                </div>

                                <hr className="border-zinc-200" />

                                {/* Dates */}
                                <div>
                                    <p className="text-[12px] font-medium text-zinc-500 uppercase tracking-wider mb-3">Tarihler</p>
                                    <div className="flex items-center justify-between">
                                        <span className="text-[13px] text-zinc-500">Oluşturulma</span>
                                        <span className="text-[13px] text-zinc-900">
                                            {format(sale.createdAt, "d MMM yyyy, HH:mm", { locale: tr })}
                                        </span>
                                    </div>
                                </div>

                                <hr className="border-zinc-200" />

                                {/* Customer */}
                                <h3 className="text-[15px] font-semibold text-zinc-900">Müşteri</h3>

                                <div>
                                    <p className="text-[12px] font-medium text-zinc-500 uppercase tracking-wider mb-1">Ad</p>
                                    <p className="text-[14px] text-zinc-900">{sale.customerName || "—"}</p>
                                </div>

                                {sale.customerId && (
                                    <div>
                                        <p className="text-[12px] font-medium text-zinc-500 uppercase tracking-wider mb-1">Müşteri ID</p>
                                        <button
                                            onClick={() => router.push(`/customers/${sale.customerId}`)}
                                            className="text-[13px] text-blue-600 hover:text-blue-700 font-mono transition-colors"
                                        >
                                            {sale.customerId}
                                        </button>
                                    </div>
                                )}

                                <hr className="border-zinc-200" />

                                {/* Summary */}
                                <h3 className="text-[15px] font-semibold text-zinc-900">Özet</h3>

                                <div className="space-y-2.5">
                                    <div className="flex items-center justify-between">
                                        <span className="text-[13px] text-zinc-500">Ürün Sayısı</span>
                                        <span className="text-[13px] text-zinc-900">{sale.items.length}</span>
                                    </div>
                                    <div className="flex items-center justify-between">
                                        <span className="text-[13px] text-zinc-500">Toplam Adet</span>
                                        <span className="text-[13px] text-zinc-900">
                                            {sale.items.reduce((sum, item) => sum + item.quantity, 0)}
                                        </span>
                                    </div>
                                    {(sale.discount || 0) > 0 && (
                                        <div className="flex items-center justify-between">
                                            <span className="text-[13px] text-zinc-500">İndirim</span>
                                            <span className="text-[13px] text-emerald-600">{formatCurrency(sale.discount || 0)}</span>
                                        </div>
                                    )}
                                    <div className="flex items-center justify-between pt-2.5 border-t border-zinc-200">
                                        <span className="text-[13px] text-zinc-700 font-medium">Net Tutar</span>
                                        <span className="text-[14px] text-zinc-900 font-semibold tabular-nums">{formatCurrency(sale.totalAmount)}</span>
                                    </div>
                                </div>

                                {/* Payment Status — only for credit sales */}
                                {sale.paymentType === "credit" && (
                                    <>
                                        <hr className="border-zinc-200" />

                                        <h3 className="text-[15px] font-semibold text-zinc-900 flex items-center gap-2">
                                            <Wallet className="w-4 h-4 text-zinc-500" />
                                            Ödeme Durumu
                                        </h3>

                                        {/* Progress Bar */}
                                        <div>
                                            <div className="flex items-center justify-between mb-2">
                                                <span className={`text-[12px] font-semibold uppercase tracking-wider ${isFullyPaid ? "text-emerald-600" : "text-amber-600"}`}>
                                                    {isFullyPaid ? "Tamamlandı" : "Kısmi Ödeme"}
                                                </span>
                                                <span className="text-[12px] text-zinc-500 tabular-nums">
                                                    %{paymentProgress.toFixed(0)}
                                                </span>
                                            </div>
                                            <div className="w-full h-2 bg-zinc-100 rounded-full overflow-hidden">
                                                <div
                                                    className={`h-full rounded-full transition-all duration-500 ${isFullyPaid ? "bg-emerald-500" : "bg-amber-500"}`}
                                                    style={{ width: `${paymentProgress}%` }}
                                                />
                                            </div>
                                        </div>

                                        {/* Payment Summary */}
                                        <div className="space-y-2">
                                            <div className="flex items-center justify-between">
                                                <span className="text-[13px] text-zinc-500">Ödenen</span>
                                                <span className="text-[13px] text-emerald-600 font-semibold tabular-nums">{formatCurrency(paidAmount)}</span>
                                            </div>
                                            <div className="flex items-center justify-between">
                                                <span className="text-[13px] text-zinc-500">Kalan Borç</span>
                                                <span className={`text-[13px] font-semibold tabular-nums ${remainingAmount > 0 ? "text-red-600" : "text-emerald-600"}`}>
                                                    {formatCurrency(remainingAmount)}
                                                </span>
                                            </div>
                                        </div>

                                        {/* Payment History */}
                                        {salePayments.length > 0 && (
                                            <div>
                                                <p className="text-[12px] font-medium text-zinc-500 uppercase tracking-wider mb-2.5">Ödeme Geçmişi</p>
                                                <div className="space-y-2">
                                                    {salePayments.map((payment) => (
                                                        <div key={payment.id} className="flex items-center justify-between py-2 px-3 bg-zinc-50 rounded-lg">
                                                            <div>
                                                                <p className="text-[13px] font-medium text-zinc-900 tabular-nums">
                                                                    {formatCurrency(payment.amount)}
                                                                </p>
                                                                <p className="text-[11px] text-zinc-400">
                                                                    {payment.description || `${getCustomerPaymentMethodLabel(payment.paymentMethod)} tahsilat`} · {format(payment.timestamp as Date, "d MMM yyyy, HH:mm", { locale: tr })}
                                                                </p>
                                                            </div>
                                                            <CircleCheck className="w-4 h-4 text-emerald-500 flex-shrink-0" />
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}

                                        {/* Payment Form */}
                                        {!isFullyPaid && !sale.refunded && (
                                            <div>
                                                {showPaymentForm ? (
                                                    <div className="space-y-3 p-4 bg-zinc-50 rounded-xl border border-zinc-200">
                                                        <div>
                                                            <label className="text-[12px] font-medium text-zinc-500 uppercase tracking-wider mb-1.5 block">Tutar</label>
                                                            <Input
                                                                type="number"
                                                                inputMode="decimal"
                                                                step="0.01"
                                                                min="0"
                                                                max={remainingAmount}
                                                                value={paymentAmount}
                                                                onChange={(e) => setPaymentAmount(e.target.value)}
                                                                placeholder={`Maks: ${formatCurrency(remainingAmount)}`}
                                                                className="h-9 text-[14px] border-zinc-200 bg-white"
                                                                autoFocus
                                                            />
                                                        </div>
                                                        <div>
                                                            <label className="text-[12px] font-medium text-zinc-500 uppercase tracking-wider mb-1.5 block">Yöntem</label>
                                                            <div className="inline-flex bg-zinc-100 rounded-lg p-0.5 gap-0.5">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setPaymentMethod("cash")}
                                                                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12px] font-medium transition-all ${paymentMethod === "cash" ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-700"}`}
                                                                >
                                                                    <Banknote className="w-3.5 h-3.5" /> Nakit
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setPaymentMethod("card")}
                                                                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12px] font-medium transition-all ${paymentMethod === "card" ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-700"}`}
                                                                >
                                                                    <CreditCard className="w-3.5 h-3.5" /> Kart
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setPaymentMethod("eft")}
                                                                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12px] font-medium transition-all ${paymentMethod === "eft" ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-700"}`}
                                                                >
                                                                    <Receipt className="w-3.5 h-3.5" /> EFT
                                                                </button>
                                                            </div>
                                                        </div>
                                                        <div className="flex gap-2 pt-1">
                                                            <Button
                                                                variant="outline"
                                                                size="sm"
                                                                onClick={() => { setShowPaymentForm(false); setPaymentAmount("") }}
                                                                disabled={isPaymentProcessing}
                                                                className="flex-1 h-8 text-[12px]"
                                                            >
                                                                İptal
                                                            </Button>
                                                            <Button
                                                                size="sm"
                                                                onClick={handleMakePayment}
                                                                disabled={isPaymentProcessing || !paymentAmount}
                                                                className="flex-1 h-8 text-[12px] bg-zinc-900 text-white hover:bg-zinc-800"
                                                            >
                                                                {isPaymentProcessing ? (
                                                                    <Loader2 className="w-3 h-3 animate-spin" />
                                                                ) : (
                                                                    "Tahsilat Yap"
                                                                )}
                                                            </Button>
                                                        </div>
                                                        {/* Quick fill buttons */}
                                                        <div className="flex gap-1.5">
                                                            <button
                                                                type="button"
                                                                onClick={() => setPaymentAmount(remainingAmount.toString())}
                                                                className="text-[11px] text-blue-600 hover:text-blue-700 font-medium transition-colors"
                                                            >
                                                                Tamamını Öde
                                                            </button>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <Button
                                                        onClick={() => setShowPaymentForm(true)}
                                                        variant="outline"
                                                        className="w-full h-9 text-[13px] font-medium bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-50 rounded-lg gap-2"
                                                    >
                                                        <Banknote className="w-4 h-4" />
                                                        Tahsilat Yap
                                                    </Button>
                                                )}
                                            </div>
                                        )}

                                        {saleActivities.length > 0 && (
                                            <div>
                                                <p className="text-[12px] font-medium text-zinc-500 uppercase tracking-wider mb-2.5">Hareket Geçmişi</p>
                                                <div className="space-y-2">
                                                    {saleActivities.map((activity) => (
                                                        <div key={activity.id} className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-3">
                                                            <div className="flex items-start justify-between gap-3">
                                                                <div className="min-w-0">
                                                                    <p className="text-[13px] font-medium text-zinc-900">{activity.title}</p>
                                                                    <p className="text-[12px] text-zinc-500 mt-1">{activity.description}</p>
                                                                    <p className="text-[11px] text-zinc-400 mt-1.5">
                                                                        {format(activity.timestamp, "d MMM yyyy, HH:mm", { locale: tr })}
                                                                    </p>
                                                                </div>
                                                                {typeof activity.amount === "number" && (
                                                                    <span
                                                                        className={`text-[12px] font-semibold tabular-nums ${
                                                                            activity.tone === "success"
                                                                                ? "text-emerald-600"
                                                                                : activity.tone === "danger"
                                                                                    ? "text-red-600"
                                                                                    : "text-zinc-700"
                                                                        }`}
                                                                    >
                                                                        {formatCurrency(activity.amount)}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </>
                                )}
                            </div>
                        </div>
                    </>
                ) : null}
            </div>

            <EditSaleModal
                open={showEditModal}
                onOpenChange={setShowEditModal}
                sale={saleForEdit}
            />
        </div>
    )
}
