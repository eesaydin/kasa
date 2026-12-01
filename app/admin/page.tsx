"use client"

import { useRouter } from "next/navigation"
import {
  Activity,
  FileSearch,
  Calendar,
  Wrench,
  GitMerge,
  ScanBarcode,
  ChevronRight,
} from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

interface SidebarItem {
    title: string
    description: string
    icon: any
    href: string
    badge?: string
    alert?: boolean
}

interface SidebarSection {
    title: string
    items: SidebarItem[]
}

export default function AdminDashboard() {
    const router = useRouter()

    const sections: SidebarSection[] = [
        {
            title: "Ürün Yönetimi",
            items: [
                {
                    title: "Barkod Kontrolcü",
                    description: "Barkod tarama ve yönetimi",
                    icon: ScanBarcode,
                    href: "/admin/barcode-tester",
                    badge: "Yeni"
                },
                {
                    title: "Ürün İnceleyici",
                    description: "Detaylı ürün analizi ve hata tespiti",
                    icon: FileSearch,
                    href: "/admin/product-inspector",
                },
                {
                    title: "Ürün Birleştirme",
                    description: "Mükerrer kayıtları temizleme",
                    icon: GitMerge,
                    href: "/admin/product-merge",
                },
            ]
        },
        {
            title: "Finans & Raporlar",
            items: [
                {
                    title: "Günlük Rapor",
                    description: "Satış ve kasa hareketleri",
                    icon: Calendar,
                    href: "/admin/reports/daily",
                },
            ]
        },
        {
            title: "Sistem & Bakım",
            items: [
                {
                    title: "Sistem Tanıları",
                    description: "Sistem sağlığı ve hata logları",
                    icon: Activity,
                    href: "/admin/diagnostics",
                },
                {
                    title: "Bakım Scriptleri",
                    description: "Toplu işlemler ve düzeltmeler",
                    icon: Wrench,
                    href: "/admin/maintenance",
                },
            ]
        }
    ]

    return (
        <div className="space-y-8 py-6">
            <div className="flex flex-col gap-2">
                <h1 className="text-3xl font-bold tracking-tight text-foreground/90">Hızlı Erişim</h1>
                <p className="text-muted-foreground text-lg max-w-2xl">
                    Sık kullanılan yönetim araçlarına buradan hızlıca ulaşabilirsiniz.
                </p>
            </div>

            <div className="grid gap-10">
                {sections.map((section, idx) => (
                    <div key={idx} className="space-y-4">
                        <h2 className="text-xl font-semibold text-foreground flex items-center gap-2 border-b pb-2">
                            {section.title}
                        </h2>

                        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                            {section.items.map((item, itemIdx) => (
                                <Card
                                    key={itemIdx}
                                    className={cn(
                                        "group relative flex flex-col items-start gap-4 p-5 text-left transition-all cursor-pointer",
                                        "hover:shadow-md hover:border-foreground/20 active:scale-[0.98]",
                                        item.alert ? "hover:border-red-200 dark:hover:border-red-900/50" : ""
                                    )}
                                    onClick={() => router.push(item.href)}
                                >
                                    <CardHeader className="p-0 flex flex-row items-center gap-3 w-full">
                                        <div className={cn(
                                            "flex h-10 w-10 items-center justify-center rounded-lg transition-colors border shadow-sm",
                                            item.alert
                                                ? "bg-red-50 text-red-600 border-red-100 dark:bg-red-950/20 dark:border-red-900/30"
                                                : "bg-background text-foreground/70 border-border group-hover:text-foreground group-hover:border-foreground/20"
                                        )}>
                                            <item.icon className="h-5 w-5" />
                                        </div>
                                        <div className="flex-1">
                                            <div className="flex items-center gap-2">
                                                <CardTitle className="text-sm font-semibold leading-none tracking-tight">
                                                    {item.title}
                                                </CardTitle>
                                                {item.badge && (
                                                    <Badge variant="secondary" className="text-[10px] h-4 px-1 bg-blue-100 text-blue-700 hover:bg-blue-100">
                                                        {item.badge}
                                                    </Badge>
                                                )}
                                            </div>
                                        </div>
                                        <ChevronRight className="h-4 w-4 text-muted-foreground/30 group-hover:text-muted-foreground transition-colors" />
                                    </CardHeader>
                                    <CardContent className="p-0">
                                        <CardDescription className="text-xs text-muted-foreground line-clamp-2">
                                            {item.description}
                                        </CardDescription>
                                    </CardContent>
                                </Card>
                            ))}
                        </div>
                    </div>
                ))}
            </div>
        </div>
    )
}
