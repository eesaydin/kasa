"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { SidebarProvider, SidebarInset, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";
import { Separator } from "@/components/ui/separator";
import { MinimizedOrdersButton } from "@/components/online-orders/order-notifications";
import { OnlineListingsProvider } from "@/contexts/online-listings-context";
import { OnlineOrdersProvider } from "@/contexts/online-orders-context";
import { AppHeaderProvider, useAppHeader } from "@/contexts/app-header-context";

interface AppLayoutProps {
  children: React.ReactNode;
}

function AppLayoutContent({ children }: AppLayoutProps) {
  const pathname = usePathname();
  const { headerButtons } = useAppHeader();

  // Dashboard should have sidebar expanded by default, others collapsed
  const isDashboard = pathname === "/";

  return (
    <SidebarProvider defaultOpen={isDashboard}>
      <AppSidebar />
      <SidebarInset>
        <header className="sticky top-0 z-50 flex h-16 shrink-0 items-center justify-between gap-2 border-b bg-background px-4">
          <div className="flex items-center gap-2 min-w-0">
            <SidebarTrigger className="-ml-1" />
            <Separator orientation="vertical" className="h-6" />
            <div className="flex items-center gap-2 text-sm font-medium truncate">
              {pathname === "/" && "Dashboard"}
              {pathname === "/pos" && "Yeni Satış"}
              {pathname === "/refund" && "Satışlar"}
              {pathname.startsWith("/refund/") && "Satış Detayı"}
              {pathname === "/customers" && "Müşteri Yönetimi"}
              {pathname === "/products" && "Ürün Yönetimi"}
              {pathname === "/stock" && "Stok Yönetimi"}
              {pathname === "/suppliers" && "Tedarikçi Yönetimi"}
              {pathname === "/reports" && "Raporlar"}
              {pathname === "/expenses" && "Gider Yönetimi"}
              {pathname === "/logs" && "Log Kayıtları"}
              {pathname === "/settings" && "Ayarlar"}
              {pathname === "/settings/online-listings" && "Online Satış Kontrolü"}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <MinimizedOrdersButton />
            {headerButtons}
          </div>
        </header>
        <main className="flex-1 overflow-auto">
          {children}
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}

export function AppLayout({ children }: AppLayoutProps) {
  const pathname = usePathname();

  // Don't show sidebar on login page or admin pages (admin has its own layout)
  if (pathname === "/login" || pathname.startsWith("/admin")) {
    return <>{children}</>;
  }

  return (
    <AppHeaderProvider>
      <OnlineListingsProvider>
        <OnlineOrdersProvider>
          <AppLayoutContent>{children}</AppLayoutContent>
        </OnlineOrdersProvider>
      </OnlineListingsProvider>
    </AppHeaderProvider>
  );
}
