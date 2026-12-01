"use client"

import { useState } from "react"
import { useAuth } from "@/contexts/auth-context"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { useToast } from "@/hooks/use-toast"
import { Loader2, CheckCircle, Play, Database, Calculator } from "lucide-react"

export default function MaintenancePage() {
    const { user, userProfile } = useAuth()
    const { toast } = useToast()

    const [reorderAnalysis, setReorderAnalysis] = useState<{
        counts: Record<string, number>
        scannedDocuments: number
        aggregationReads: number
        estimatedReadsOnRun: number
        estimatedWrites: number
        rangeStart: string
        rangeEnd: string
    } | null>(null)
    const [reorderBusy, setReorderBusy] = useState<"analyze" | "run" | null>(null)
    const [reorderResult, setReorderResult] = useState<{ updatedProducts: number; updatedSuppliers: number; catalogs: number; writes: number } | null>(null)

    const isAdmin = userProfile?.role === "admin"

    const callReorderMaintenance = async (action: "analyze" | "run") => {
        if (!user) throw new Error("Kullanıcı oturumu bulunamadı")
        const token = await user.getIdToken()
        const response = await fetch("/api/admin/reorder-stats", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({ action, confirm: action === "run" }),
        })
        const payload = await response.json()
        if (!response.ok) throw new Error(payload.error || "İşlem başarısız")
        return payload
    }

    const handleReorderAnalyze = async () => {
        setReorderBusy("analyze")
        setReorderResult(null)
        try {
            setReorderAnalysis(await callReorderMaintenance("analyze"))
        } catch (error) {
            toast({ title: "Analiz başarısız", description: error instanceof Error ? error.message : "Beklenmeyen hata", variant: "destructive" })
        } finally {
            setReorderBusy(null)
        }
    }

    const handleReorderRun = async () => {
        if (!reorderAnalysis) return
        const approved = window.confirm(
            `${reorderAnalysis.estimatedReadsOnRun.toLocaleString("tr-TR")} belge okunacak ve yaklaşık ${reorderAnalysis.estimatedWrites.toLocaleString("tr-TR")} belge yazılacak. Sipariş istatistiklerini hazırlamayı açıkça onaylıyor musunuz?`
        )
        if (!approved) return
        setReorderBusy("run")
        try {
            const payload = await callReorderMaintenance("run")
            setReorderResult(payload)
            setReorderAnalysis(null)
            toast({ title: "Sipariş istatistikleri hazır", description: `${payload.updatedProducts} ürün ve ${payload.catalogs} katalog güncellendi.` })
        } catch (error) {
            toast({ title: "Onarım başarısız", description: error instanceof Error ? error.message : "Beklenmeyen hata", variant: "destructive" })
        } finally {
            setReorderBusy(null)
        }
    }

    if (!isAdmin) {
        return (
            <div className="p-8 text-center text-muted-foreground">
                Yetkisiz erişim.
            </div>
        )
    }

    return (
        <div className="space-y-6 py-6 max-w-4xl">
            <div>
                <h1 className="text-3xl font-bold tracking-tight">Bakım & Onarım</h1>
                <p className="text-muted-foreground">Sistem verileri üzerinde toplu bakım işlemleri.</p>
            </div>

            <div className="grid gap-6">
                <Card>
                    <CardHeader>
                        <div className="flex items-center gap-2">
                            <Database className="h-5 w-5 text-primary" />
                            <CardTitle>Sipariş İstatistiklerini Hazırla / Onar</CardTitle>
                        </div>
                        <CardDescription>
                            Son 120 günlük net ürün talebini, tedarikçi kataloglarını ve özet sayaçlarını tekrar çalıştırılabilir biçimde oluşturur. Bugünün canlı kovaları korunur.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="rounded-md bg-muted p-4 text-sm text-muted-foreground">
                            Önce aggregation count ile düşük maliyetli analiz yapılır. Veri taraması ve en fazla 400 yazımlık batch işlemleri yalnız açık onayınızdan sonra başlar.
                        </div>
                        <div className="flex flex-wrap gap-3">
                            <Button onClick={handleReorderAnalyze} disabled={reorderBusy !== null} variant={reorderAnalysis ? "outline" : "default"}>
                                {reorderBusy === "analyze" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Calculator className="mr-2 h-4 w-4" />}
                                Maliyeti Analiz Et
                            </Button>
                            {reorderAnalysis && (
                                <Button onClick={handleReorderRun} disabled={reorderBusy !== null} className="bg-green-600 hover:bg-green-700">
                                    {reorderBusy === "run" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />}
                                    Açık Onayla Çalıştır
                                </Button>
                            )}
                        </div>
                        {reorderAnalysis && (
                            <div className="grid grid-cols-2 gap-3 rounded-md border p-4 text-sm sm:grid-cols-4">
                                <div><p className="text-muted-foreground">Analiz okuması</p><p className="text-lg font-semibold">{reorderAnalysis.aggregationReads.toLocaleString("tr-TR")}</p></div>
                                <div><p className="text-muted-foreground">Çalıştırma okuması</p><p className="text-lg font-semibold">{reorderAnalysis.estimatedReadsOnRun.toLocaleString("tr-TR")}</p></div>
                                <div><p className="text-muted-foreground">Tahmini yazım</p><p className="text-lg font-semibold">{reorderAnalysis.estimatedWrites.toLocaleString("tr-TR")}</p></div>
                                <div><p className="text-muted-foreground">Etkilenen ürün</p><p className="text-lg font-semibold">{(reorderAnalysis.counts.products || 0).toLocaleString("tr-TR")}</p></div>
                                <div className="col-span-2 text-xs text-muted-foreground sm:col-span-4">Satış: {reorderAnalysis.counts.sales || 0}, iade: {reorderAnalysis.counts.refunds || 0}, alım: {reorderAnalysis.counts.purchases || 0}, ödeme: {reorderAnalysis.counts.payments || 0}</div>
                            </div>
                        )}
                        {reorderResult && <div className="flex items-center gap-2 text-sm font-medium text-green-700"><CheckCircle className="h-4 w-4" />{reorderResult.updatedProducts} ürün, {reorderResult.updatedSuppliers} tedarikçi ve {reorderResult.catalogs} katalog hazırlandı ({reorderResult.writes} yazım).</div>}
                    </CardContent>
                </Card>
            </div>
        </div>
    )
}
