"use client"

import { WifiOff, RefreshCcw, Home, ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"

export default function OfflinePage() {
    return (
        <div className="min-h-screen bg-background flex items-center justify-center p-4">
            <div className="max-w-md w-full text-center space-y-6">
                {/* Icon */}
                <div className="mx-auto w-24 h-24 rounded-full bg-muted flex items-center justify-center">
                    <WifiOff className="w-12 h-12 text-muted-foreground" />
                </div>

                {/* Title */}
                <div className="space-y-2">
                    <h1 className="text-2xl font-bold text-foreground">Çevrimdışı</h1>
                    <p className="text-muted-foreground">
                        İnternet bağlantınız kesildi. Lütfen bağlantınızı kontrol edip tekrar deneyin.
                    </p>
                </div>

                {/* Info Box */}
                <div className="bg-muted/50 rounded-lg p-4 text-sm text-muted-foreground">
                    <p>
                        <strong>Not:</strong> Daha önce ziyaret ettiğiniz sayfalar ve yapılan satışlar
                        internet bağlantısı geldiğinde otomatik olarak senkronize edilecektir.
                    </p>
                </div>

                {/* Actions */}
                <div className="flex flex-col gap-3">
                    <Button
                        onClick={() => window.location.reload()}
                        className="w-full"
                    >
                        <RefreshCcw className="w-4 h-4 mr-2" />
                        Tekrar Dene
                    </Button>

                    <div className="flex gap-3">
                        <Button
                            variant="outline"
                            onClick={() => window.history.back()}
                            className="flex-1"
                        >
                            <ArrowLeft className="w-4 h-4 mr-2" />
                            Geri
                        </Button>
                        <Button
                            variant="outline"
                            onClick={() => window.location.href = "/"}
                            className="flex-1"
                        >
                            <Home className="w-4 h-4 mr-2" />
                            Ana Sayfa
                        </Button>
                    </div>
                </div>
            </div>
        </div>
    )
}
