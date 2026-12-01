"use client"

import * as React from "react"
import {
  Activity,
  FileSearch,
  Calendar,
  Wrench,
  GitMerge,
  ScanBarcode,
  LayoutDashboard,
  ShieldCheck,
  ArrowUpRight,
  TrendingUp,
  ImageIcon,
} from "lucide-react"
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarGroupContent,
    SidebarGroupLabel,
    SidebarHeader,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarRail,
} from "@/components/ui/sidebar"
import { usePathname } from "next/navigation"
import Link from "next/link"

const data = {
    groups: [
        {
            title: "Genel",
            items: [
                {
                    title: "Genel Bakış",
                    url: "/admin",
                    icon: LayoutDashboard,
                },
            ],
        },
        {
            title: "Ürün Yönetimi",
            items: [
                {
                    title: "Barkod Kontrolcü",
                    url: "/admin/barcode-tester",
                    icon: ScanBarcode,
                },
                {
                    title: "Ürün İnceleyici",
                    url: "/admin/product-inspector",
                    icon: FileSearch,
                },
                {
                    title: "Ürün Birleştirme",
                    url: "/admin/product-merge",
                    icon: GitMerge,
                },
                {
                    title: "Görsel Hata Tespit",
                    url: "/admin/missing-images",
                    icon: ImageIcon,
                },
            ],
        },
        {
            title: "Finans & Raporlar",
            items: [
                {
                    title: "Günlük Rapor",
                    url: "/admin/reports/daily",
                    icon: Calendar,
                },
                {
                    title: "Kâr Optimizasyonu",
                    url: "/admin/profit-optimizer",
                    icon: TrendingUp,
                },
            ],
        },
        {
            title: "Sistem & Bakım",
            items: [
                {
                    title: "Sistem Tanıları",
                    url: "/admin/diagnostics",
                    icon: Activity,
                },
                {
                    title: "Bakım Scriptleri",
                    url: "/admin/maintenance",
                    icon: Wrench,
                },
                {
                    title: "Hata Bildirimleri",
                    url: "/admin/bug-reports",
                    icon: ShieldCheck,
                },
            ],
        },
    ],
}

export function AdminSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
    const pathname = usePathname()

    return (
        <Sidebar collapsible="icon" {...props}>
            <SidebarHeader>
                <SidebarMenu>
                    <SidebarMenuItem>
                        <SidebarMenuButton size="lg" asChild>
                            <Link href="/admin">
                                <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                                    <ShieldCheck className="size-5" />
                                </div>
                                <div className="flex flex-col gap-0.5 leading-none">
                                    <span className="font-semibold">System Admin</span>
                                    <span className="text-xs text-muted-foreground font-mono">v2.4.0</span>
                                </div>
                            </Link>
                        </SidebarMenuButton>
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarHeader>
            <SidebarContent>
                {data.groups.map((group) => (
                    <SidebarGroup key={group.title}>
                        <SidebarGroupLabel>{group.title}</SidebarGroupLabel>
                        <SidebarGroupContent>
                            <SidebarMenu>
                                {group.items.map((item) => {
                                    const isActive = pathname === item.url
                                    return (
                                        <SidebarMenuItem key={item.title}>
                                            <SidebarMenuButton
                                                asChild
                                                isActive={isActive}
                                                tooltip={item.title}
                                            >
                                                <Link href={item.url}>
                                                    <item.icon />
                                                    <span>{item.title}</span>
                                                </Link>
                                            </SidebarMenuButton>
                                        </SidebarMenuItem>
                                    )
                                })}
                            </SidebarMenu>
                        </SidebarGroupContent>
                    </SidebarGroup>
                ))}
            </SidebarContent>
            <SidebarFooter>
                <SidebarMenu>
                    <SidebarMenuItem>
                        <SidebarMenuButton asChild>
                            <Link href="/">
                                <ArrowUpRight className="rotate-180" />
                                <span>Mağazaya Dön</span>
                            </Link>
                        </SidebarMenuButton>
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarFooter>
            <SidebarRail />
        </Sidebar>
    )
}
