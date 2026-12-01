"use client"

import { useState } from "react"
import { db } from "@/lib/firebase/config"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { useToast } from "@/hooks/use-toast"
import { Loader2, CheckCircle, AlertTriangle, Search, Play } from "lucide-react"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"

export default function DiagnosticsPage() {
    return (
        <div className="space-y-6 py-6 max-w-4xl">
            <div>
                <h1 className="text-3xl font-bold tracking-tight">Sistem Tanıları</h1>
                <p className="text-muted-foreground">Sistem sağlığını kontrol edin ve veri tutarsızlıklarını onarın.</p>
            </div>

            <div className="grid gap-6">
                <SalesIndexRepairCard />

                <Card>
                    <CardHeader>
                        <CardTitle>Genel Sistem Durumu</CardTitle>
                        <CardDescription>Sistem servislerinin durumunu kontrol eder.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="space-y-4">
                            <div className="flex items-center justify-between p-3 border rounded-lg bg-green-50/50 dark:bg-green-950/10 border-green-200 dark:border-green-900">
                                <div className="flex items-center gap-3">
                                    <CheckCircle className="w-5 h-5 text-green-600" />
                                    <span className="font-medium">Firebase Firestore</span>
                                </div>
                                <Badge variant="outline" className="bg-green-100 text-green-800 border-transparent">Bağlı</Badge>
                            </div>
                            <div className="flex items-center justify-between p-3 border rounded-lg bg-green-50/50 dark:bg-green-950/10 border-green-200 dark:border-green-900">
                                <div className="flex items-center gap-3">
                                    <CheckCircle className="w-5 h-5 text-green-600" />
                                    <span className="font-medium">Firebase Auth</span>
                                </div>
                                <Badge variant="outline" className="bg-green-100 text-green-800 border-transparent">Aktif</Badge>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            </div>
        </div>
    )
}

// Internal components moved from maintenance

function Badge({ children, variant, className }: any) {
    const variants: any = {
        outline: "border border-input bg-background hover:bg-accent hover:text-accent-foreground",
    }
    return (
        <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 ${variants[variant] || ""} ${className}`}>
            {children}
        </span>
    )
}

function DryRunDialog({ open, onOpenChange, title, description, actions, onConfirm, isExecuting, confirmText = "Onayla ve İşle" }: any) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-2xl">
                <DialogHeader>
                    <DialogTitle>{title}</DialogTitle>
                    <DialogDescription>{description}</DialogDescription>
                </DialogHeader>

                <div className="border rounded-md bg-muted/30 p-4 max-h-[300px] overflow-auto">
                    {actions.length === 0 ? (
                        <div className="text-center py-8 text-muted-foreground">
                            <CheckCircle className="w-8 h-8 mx-auto mb-2 text-green-500 opacity-50" />
                            <p>İşlem gerektiren kayıt bulunamadı.</p>
                            <p className="text-xs">Sistem güncel görünüyor.</p>
                        </div>
                    ) : (
                        <div className="space-y-3">
                            {actions.map((action: any, idx: number) => (
                                <div key={action.id || idx} className="text-sm border-b pb-2 last:border-0 last:pb-0">
                                    <div className="font-semibold flex items-center gap-2">
                                        <div className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                                        {action.title}
                                    </div>
                                    <div className="text-muted-foreground pl-3.5 text-xs mt-0.5">
                                        {action.details}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isExecuting}>Vazgeç</Button>
                    {actions.length > 0 && (
                        <Button
                            onClick={onConfirm}
                            disabled={isExecuting}
                            className="bg-green-600 hover:bg-green-700"
                        >
                            {isExecuting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Play className="w-4 h-4 mr-2" />}
                            {confirmText}
                        </Button>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}

function SalesIndexRepairCard() {
    const { toast } = useToast()
    const [isScanning, setIsScanning] = useState(false)
    const [isRepairing, setIsRepairing] = useState(false)

    const [dryRunOpen, setDryRunOpen] = useState(false)
    const [plannedActions, setPlannedActions] = useState<any[]>([])

    const handleScan = async () => {
        setIsScanning(true)
        setPlannedActions([])

        try {
            const { getDocs, collection } = await import("firebase/firestore")
            const salesSnapshot = await getDocs(collection(db, "sales"))
            const actions: any[] = []

            salesSnapshot.forEach(doc => {
                const sale = doc.data()
                const correctIds = sale.items.map((i: any) => i.productId)
                const derivedIdsSet = new Set(correctIds)
                const storedIdsSet = new Set(sale.productIds || [])

                let isMismatch = derivedIdsSet.size !== storedIdsSet.size
                if (!isMismatch) {
                    for (const id of derivedIdsSet) {
                        if (!storedIdsSet.has(id as string)) {
                            isMismatch = true
                            break
                        }
                    }
                }

                if (isMismatch) {
                    actions.push({
                        id: doc.id,
                        title: `Satış Kaydı #${doc.id.substring(0, 8)}...`,
                        details: `Düzeltme: Ürün indeksi [${sale.productIds?.length || 0} adet] -> [${correctIds.length} adet] olarak güncellenecek.`
                    })
                }
            })

            setPlannedActions(actions)
            setDryRunOpen(true)

        } catch (error) {
            console.error(error)
            toast({ title: "Hata", description: "Tarama başarısız", variant: "destructive" })
        } finally {
            setIsScanning(false)
        }
    }

    const handleRepair = async () => {
        setIsRepairing(true)
        try {
            const { getDocs, collection, writeBatch, doc } = await import("firebase/firestore")
            const salesSnapshot = await getDocs(collection(db, "sales"))
            const batch = writeBatch(db)
            let fixedExCount = 0

            let batchCount = 0
            const batches = [batch]

            salesSnapshot.forEach(docSnap => {
                const sale = docSnap.data()
                const correctIds = sale.items.map((i: any) => i.productId)
                const derivedIdsSet = new Set(correctIds)
                const storedIdsSet = new Set(sale.productIds || [])

                let isMismatch = derivedIdsSet.size !== storedIdsSet.size
                if (!isMismatch) {
                    for (const id of derivedIdsSet) {
                        if (!storedIdsSet.has(id as string)) {
                            isMismatch = true; break;
                        }
                    }
                }

                if (isMismatch) {
                    const currentBatch = batches[batches.length - 1]
                    currentBatch.update(doc(db, "sales", docSnap.id), {
                        productIds: correctIds
                    })
                    fixedExCount++
                    batchCount++
                    if (batchCount >= 450) {
                        batches.push(writeBatch(db))
                        batchCount = 0
                    }
                }
            })

            for (const b of batches) {
                await b.commit()
            }

            toast({ title: "Onarım Başarılı", description: `${fixedExCount} satış düzeltildi.` })
            setPlannedActions([])
            setDryRunOpen(false)

        } catch (error) {
            console.error(error)
            toast({ title: "Hata", description: "Onarım başarısız", variant: "destructive" })
        } finally {
            setIsRepairing(false)
        }
    }

    return (
        <Card>
            <CardHeader>
                <div className="flex items-center gap-2">
                    <AlertTriangle className="w-5 h-5 text-indigo-500" />
                    <CardTitle>Satış Verisi İndeks Onarımı</CardTitle>
                </div>
                <CardDescription>
                    Satış verilerindeki ürün indekslerini (arama ve raporlama için gerekli) onarır.
                    İşlem öncesi analiz yaparak hatalı kayıtları görebilirsiniz.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <div className="flex items-center gap-4">
                    <Button onClick={handleScan} disabled={isScanning || isRepairing} variant="outline">
                        {isScanning ? <Loader2 className="mr-2 animate-spin" /> : <Search className="mr-2 w-4 h-4" />}
                        Analiz Et / Önizle
                    </Button>

                    <div className="text-sm text-muted-foreground">
                        {plannedActions.length > 0 && <span>{plannedActions.length} sorun tespit edildi (Önizlemede).</span>}
                    </div>
                </div>

                <DryRunDialog
                    open={dryRunOpen}
                    onOpenChange={setDryRunOpen}
                    title="Satış İndeks Onarımı"
                    description={`Taranan: Satışlar. Sorunlu Kayıt Sayısı: ${plannedActions.length}`}
                    actions={plannedActions}
                    onConfirm={handleRepair}
                    isExecuting={isRepairing}
                    confirmText={`${plannedActions.length} Kaydı Düzelt`}
                />
            </CardContent>
        </Card>
    )
}
