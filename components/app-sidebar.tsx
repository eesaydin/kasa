"use client";

import * as React from "react";
import { brand } from "@/lib/brand";
import Link from "next/link";
import {
  ShoppingCart,
  RotateCcw,
  Users,
  Package,
  Wallet,
  FileText,
  Truck,
  Settings,
  LogOut,
  ScrollText,
  LayoutDashboard,
  Bug,
  Star,
} from "lucide-react";
import { ErrorReporterModal } from "@/components/error-reporter-modal";
import { useRouter, usePathname } from "next/navigation";
import { useAuth } from "@/contexts/auth-context";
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
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { CompactOfflineIndicator } from "@/components/offline-indicator";

interface NavItem {
  title: string;
  url: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

// Tüm sayfalar - hızlı erişime eklenebilir
export const ALL_PAGES: NavItem[] = [
  { title: "Gösterge Paneli", url: "/", icon: LayoutDashboard },
  { title: "Yeni Satış", url: "/pos", icon: ShoppingCart },
  { title: "Satışlar", url: "/refund", icon: RotateCcw },
  { title: "Müşteriler", url: "/customers", icon: Users },
  { title: "Ürünler", url: "/products", icon: Package, adminOnly: true },
  { title: "Tedarikçiler", url: "/suppliers", icon: Truck, adminOnly: true },
  { title: "Raporlar", url: "/reports", icon: FileText, adminOnly: true },
  { title: "Gelir Gider", url: "/expenses", icon: Wallet, adminOnly: true },
];

// Varsayılan hızlı erişim sıralaması
export const DEFAULT_QUICK_ACCESS_ORDER = ["/", "/pos", "/refund", "/products", "/reports"];

export function AppSidebar() {
  const router = useRouter();
  const pathname = usePathname();
  const { userProfile, signOut } = useAuth();
  const { isMobile, openMobile, setOpenMobile } = useSidebar();
  const [isErrorModalOpen, setIsErrorModalOpen] = React.useState(false);

  const isAdmin = userProfile?.role === "admin";

  // Hızlı erişim URL'leri
  const quickAccessUrls = userProfile?.quickAccessOrder || DEFAULT_QUICK_ACCESS_ORDER;

  // Hızlı erişim öğelerini kullanıcı tercihine göre sırala
  const quickAccessItems = React.useMemo(() => {
    return quickAccessUrls
      .map((url) => ALL_PAGES.find((item) => item.url === url))
      .filter((item): item is NavItem => item !== undefined)
      .filter((item) => !item.adminOnly || isAdmin); // Admin only öğeleri sadece admin görebilir
  }, [quickAccessUrls, isAdmin]);

  // Hızlı erişimde olmayan diğer öğeler
  const otherItems = React.useMemo(() => {
    return ALL_PAGES.filter((item) => {
      // Hızlı erişimde olanları gösterme
      if (quickAccessUrls.includes(item.url)) return false;
      // Admin only öğeleri sadece admin görebilir
      if (item.adminOnly && !isAdmin) return false;
      return true;
    });
  }, [quickAccessUrls, isAdmin]);

  // Auto-close mobile sidebar on navigation
  const prevPathnameRef = React.useRef(pathname);

  React.useEffect(() => {
    // Only close if pathname actually changed (not on initial mount)
    if (isMobile && openMobile && prevPathnameRef.current !== pathname) {
      setOpenMobile(false);
    }
    prevPathnameRef.current = pathname;
  }, [pathname, isMobile, openMobile, setOpenMobile]);

  const handleLogout = async () => {
    try {
      await signOut();
      router.push("/login");
    } catch (error) {
      console.error("Logout failed:", error);
    }
  };

  const isActive = (url: string) => {
    if (url === "/") {
      return pathname === "/";
    }
    return pathname.startsWith(url);
  };

  return (
    <Sidebar>
      <SidebarHeader className="border-b border-sidebar-border h-16 flex items-center justify-center overflow-hidden p-0">
        <div className="flex items-center justify-center w-full h-full px-4 py-2 group-data-[collapsible=icon]:opacity-0 transition-opacity duration-200">
          <img src={brand.logo} alt={brand.name} className="h-full w-auto object-contain" />
        </div>
      </SidebarHeader>

      <SidebarContent>
        {/* Hızlı Erişim */}
        <SidebarGroup>
          <SidebarGroupLabel className="flex items-center gap-1.5">
            <Star className="h-3 w-3" />
            Hızlı Erişim
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {quickAccessItems.map((item) => (
                <SidebarMenuItem key={item.url}>
                  <SidebarMenuButton
                    asChild
                    isActive={isActive(item.url)}
                    tooltip={item.title}
                  >
                    <Link href={item.url}>
                      <item.icon className="h-4 w-4" />
                      <span>{item.title}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {/* Diğer Sayfalar */}
        {otherItems.length > 0 && (
          <>
            <SidebarSeparator />
            <SidebarGroup>
              <SidebarGroupLabel>Diğer</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {otherItems.map((item) => (
                    <SidebarMenuItem key={item.url}>
                      <SidebarMenuButton
                        asChild
                        isActive={isActive(item.url)}
                        tooltip={item.title}
                      >
                        <Link href={item.url}>
                          <item.icon className="h-4 w-4" />
                          <span>{item.title}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </>
        )}

        {/* Settings Section */}
        <SidebarSeparator />
        <SidebarGroup>
          <SidebarGroupLabel>Sistem</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  isActive={isActive("/settings")}
                  tooltip="Ayarlar"
                >
                  <Link href="/settings">
                    <Settings className="h-4 w-4" />
                    <span>Ayarlar</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              {isAdmin && (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    asChild
                    isActive={isActive("/logs")}
                    tooltip="Log Kayıtları"
                  >
                    <Link href="/logs">
                      <ScrollText className="h-4 w-4" />
                      <span>Log Kayıtları</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}
              <SidebarMenuItem>
                <SidebarMenuButton onClick={() => setIsErrorModalOpen(true)} tooltip="Hata Bildir">
                  <Bug className="h-4 w-4" />
                  <span>Hata Bildir</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton onClick={handleLogout} tooltip="Çıkış Yap">
                  <LogOut className="h-4 w-4" />
                  <span>Çıkış Yap</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border p-4 space-y-3 min-h-[104px]">
        <div className="flex items-center gap-3 group-data-[collapsible=icon]:justify-center h-8">
          <Avatar className="h-8 w-8">
            <AvatarFallback className="bg-accent text-accent-foreground text-xs">
              {userProfile?.email?.charAt(0).toUpperCase() || "U"}
            </AvatarFallback>
          </Avatar>
          <div className="flex flex-col flex-1 min-w-0 group-data-[collapsible=icon]:opacity-0 group-data-[collapsible=icon]:absolute transition-opacity duration-200">
            <span className="text-sm font-medium text-sidebar-foreground truncate">
              {userProfile?.name || userProfile?.email?.split("@")[0] || "User"}
            </span>
            <span className="text-xs text-sidebar-foreground/60 truncate">
              {isAdmin ? "Yönetici" : "Kullanıcı"}
            </span>
          </div>
        </div>
        <div className="flex items-center justify-center h-[14px]">
          <div className="group-data-[collapsible=icon]:[&_span]:hidden">
            <CompactOfflineIndicator />
          </div>
        </div>
      </SidebarFooter>
      <ErrorReporterModal open={isErrorModalOpen} onOpenChange={setIsErrorModalOpen} />
    </Sidebar>
  );
}
