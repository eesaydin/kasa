"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, Clipboard, FileSpreadsheet, FileText, Package, PackageCheck, Sparkles } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { useProductsContext } from "@/contexts/products-context";
import { useSuppliersContext } from "@/contexts/suppliers-context";
import { useSupplierCatalog } from "@/hooks/use-reorder-assistant";
import {
  calculateReorderSuggestions,
  REORDER_STATS_SCHEMA_VERSION,
  type ReorderDemandMode,
  type ReorderRiskFilter,
  type ReorderSettings,
} from "@/lib/reorder/core";
import {
  buildWhatsAppOrderText,
  exportReorderExcel,
  exportReorderPdf,
  type ReorderExportRow,
} from "@/lib/reorder/export";
import { ProductPreview } from "@/components/image-preview";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { formatCurrency, formatNumber } from "@/lib/utils/number-format";

const defaultSettings: ReorderSettings = {
  demandMode: "smart",
  targetDays: 30,
  riskFilter: "all",
  includeNoDemand: false,
  includeOtherLastSupplier: true,
};

const riskLabels: Record<ReorderRiskFilter, string> = {
  all: "Tüm öneriler",
  out: "Stokta olmayanlar",
  week: "7 gün içinde bitecekler",
  month: "30 gün içinde bitecekler",
  rising: "Satış hızı yükselenler",
};

const confidenceLabels = { low: "Düşük", medium: "Orta", high: "Yüksek" } as const;
const confidenceClasses = {
  low: "border-amber-300 bg-amber-50 text-amber-700",
  medium: "border-blue-300 bg-blue-50 text-blue-700",
  high: "border-emerald-300 bg-emerald-50 text-emerald-700",
} as const;

function coverBadgeClasses(days: number | null) {
  if (days === null) return "border-zinc-200 bg-zinc-50 text-zinc-500";
  if (days <= 7) return "border-red-300 bg-red-50 text-red-700";
  if (days <= 30) return "border-amber-300 bg-amber-50 text-amber-700";
  return "border-emerald-300 bg-emerald-50 text-emerald-700";
}

export default function SupplierOrderAssistantPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { toast } = useToast();
  const { userProfile, loading: authLoading } = useAuth();
  const { products, loading: productsLoading } = useProductsContext();
  const { suppliers, loading: suppliersLoading } = useSuppliersContext();
  const { catalog, loading: catalogLoading, error: catalogError } = useSupplierCatalog(id, userProfile?.role === "admin");
  const [settings, setSettings] = useState(defaultSettings);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const supplier = suppliers.find((item) => item.id === id);

  const suggestions = useMemo(() => catalog ? calculateReorderSuggestions({
    products,
    supplierId: id,
    catalog,
    settings,
  }) : [], [catalog, id, products, settings]);
  const productById = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const supplierById = useMemo(() => new Map(suppliers.map((entry) => [entry.id, entry])), [suppliers]);
  const tableRows = useMemo(() => suggestions.map((item) => ({
    ...item,
    orderQuantity: quantities[item.productId] ?? item.suggestedQuantity,
  })), [quantities, suggestions]);

  useEffect(() => {
    setSelected(new Set(suggestions.map((item) => item.productId)));
    setQuantities(Object.fromEntries(suggestions.map((item) => [item.productId, item.suggestedQuantity])));
  }, [suggestions]);

  const selectedRows = useMemo<ReorderExportRow[]>(() => suggestions
    .filter((item) => selected.has(item.productId) && Number(quantities[item.productId]) > 0)
    .map((item) => ({ ...item, orderQuantity: Number(quantities[item.productId]) })),
  [quantities, selected, suggestions]);
  const orderTotal = selectedRows.reduce((sum, item) => sum + item.orderQuantity * item.lastUnitCost, 0);
  const maintenanceRequired = catalog && (
    catalog.schemaVersion !== REORDER_STATS_SCHEMA_VERSION ||
    Object.keys(catalog.products || {}).some((productId) => {
      const product = products.find((item) => item.id === productId);
      return !product?.reorderStats?.days || product.reorderStats.schemaVersion !== REORDER_STATS_SCHEMA_VERSION;
    })
  );

  const toggleAll = (checked: boolean) => setSelected(checked ? new Set(suggestions.map((item) => item.productId)) : new Set());
  const exportRows = async (kind: "copy" | "pdf" | "excel") => {
    if (!supplier || selectedRows.length === 0) return;
    try {
      if (kind === "copy") await navigator.clipboard.writeText(buildWhatsAppOrderText(supplier.name, selectedRows));
      if (kind === "pdf") await exportReorderPdf(supplier.name, selectedRows);
      if (kind === "excel") await exportReorderExcel(supplier.name, selectedRows);
      toast({ title: "Hazır", description: kind === "copy" ? "Sipariş metni panoya kopyalandı." : "Dosya oluşturuldu." });
    } catch (error) {
      toast({ title: "Dışa aktarma başarısız", description: error instanceof Error ? error.message : "Beklenmeyen hata", variant: "destructive" });
    }
  };

  if (authLoading) {
    return <div className="container mx-auto space-y-4 p-4 sm:p-6"><Skeleton className="h-10 w-72" /><Skeleton className="h-40 w-full" /><Skeleton className="h-96 w-full" /></div>;
  }
  if (userProfile?.role !== "admin") return <div className="p-8 text-center text-muted-foreground">Bu sayfaya yalnızca yöneticiler erişebilir.</div>;
  if (productsLoading || suppliersLoading || catalogLoading) {
    return <div className="container mx-auto space-y-4 p-4 sm:p-6"><Skeleton className="h-10 w-72" /><Skeleton className="h-40 w-full" /><Skeleton className="h-96 w-full" /></div>;
  }
  if (!supplier) return <div className="p-8 text-center text-muted-foreground">Tedarikçi bulunamadı.</div>;
  if (!catalog || catalogError) {
    const permissionDenied = catalogError === "permission-denied";
    return (
      <div className="container mx-auto space-y-5 p-4 sm:p-6">
        <Button variant="ghost" onClick={() => router.push(`/suppliers/${id}`)}><ArrowLeft className="mr-2 h-4 w-4" />Tedarikçiye dön</Button>
        <Alert className="border-amber-300 bg-amber-50"><AlertTriangle /><AlertTitle>{permissionDenied ? "Katalog hazır, ancak okuma izni yok" : "İstatistikler hazır değil"}</AlertTitle><AlertDescription>{permissionDenied ? "Backfill tamamlanmış görünüyor. supplier_catalogs erişimi için güncel Firestore kurallarını deploy edin." : "Ham satış veya alım sorgusuna geri düşülmedi. Önce bakım ekranından Sipariş İstatistiklerini Hazırla/Onar işlemini çalıştırın."}</AlertDescription></Alert>
        {!permissionDenied && <Button onClick={() => router.push("/admin/maintenance")}>Bakım ekranına git</Button>}
      </div>
    );
  }

  return (
    <div className="container mx-auto space-y-4 p-4 sm:space-y-6 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => router.push(`/suppliers/${id}`)}><ArrowLeft className="h-5 w-5" /></Button>
          <div><h1 className="flex items-center gap-2 text-xl font-bold sm:text-3xl"><Sparkles className="h-5 w-5 text-primary" />Akıllı Sipariş</h1><p className="text-sm text-muted-foreground">{supplier.name}</p></div>
        </div>
        <div className="flex flex-wrap gap-2 sm:justify-end">
          <Button variant="outline" size="sm" disabled={!selectedRows.length} onClick={() => exportRows("copy")}><Clipboard className="mr-2 h-4 w-4" />Kopyala</Button>
          <Button variant="outline" size="sm" disabled={!selectedRows.length} onClick={() => exportRows("pdf")}><FileText className="mr-2 h-4 w-4" />PDF</Button>
          <Button variant="outline" size="sm" disabled={!selectedRows.length} onClick={() => exportRows("excel")}><FileSpreadsheet className="mr-2 h-4 w-4" />Excel</Button>
        </div>
      </div>

      {maintenanceRequired && <Alert className="border-amber-300 bg-amber-50"><AlertTriangle /><AlertTitle>Eksik veya eski istatistik şeması</AlertTitle><AlertDescription>Sonuçların tamamlanması için bakım ekranındaki onarım işlemini çalıştırın. Ham koleksiyonlara otomatik sorgu yapılmadı.</AlertDescription></Alert>}

      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base">Hesaplama ayarları</CardTitle></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-2"><Label>Talep hesabı</Label><Select value={settings.demandMode} onValueChange={(value) => setSettings((old) => ({ ...old, demandMode: value as ReorderDemandMode }))}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="smart">Akıllı 30/60/90 (%55/%30/%15)</SelectItem><SelectItem value="30">Son 30 gün</SelectItem><SelectItem value="60">Son 60 gün</SelectItem><SelectItem value="90">Son 90 gün</SelectItem></SelectContent></Select></div>
          <div className="space-y-2"><Label>Hazır görünüm</Label><Select value={settings.riskFilter} onValueChange={(value) => setSettings((old) => ({ ...old, riskFilter: value as ReorderRiskFilter }))}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(riskLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-2"><Label htmlFor="target-days">Hedef stok (gün)</Label><Input id="target-days" type="number" min={1} max={120} value={settings.targetDays} onChange={(event) => setSettings((old) => ({ ...old, targetDays: Math.min(120, Math.max(1, Number(event.target.value) || 1)) }))} /></div>
          <div className="space-y-3 pt-1 sm:pt-7"><label className="flex items-center gap-2 text-sm"><Checkbox checked={settings.includeNoDemand} onCheckedChange={(value) => setSettings((old) => ({ ...old, includeNoDemand: value === true }))} />90 günde talebi olmayanları göster</label><label className="flex items-center gap-2 text-sm"><Checkbox checked={settings.includeOtherLastSupplier} onCheckedChange={(value) => setSettings((old) => ({ ...old, includeOtherLastSupplier: value === true }))} />Son alımı başka tedarikçiden olanlar</label></div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="p-4"><p className="text-xs text-muted-foreground">Önerilen / seçili</p><p className="text-2xl font-bold">{suggestions.length} / {selectedRows.length}</p></Card>
        <Card className="p-4"><p className="text-xs text-muted-foreground">Stokta olmayan</p><p className="text-2xl font-bold text-red-600">{suggestions.filter((item) => item.isOutOfStock).length}</p></Card>
        <Card className="p-4"><p className="text-xs text-muted-foreground">Düşük güven</p><p className="text-2xl font-bold text-amber-600">{suggestions.filter((item) => item.confidence === "low").length}</p></Card>
        <Card className="p-4"><p className="text-xs text-muted-foreground">Tahmini sipariş</p><p className="text-xl font-bold">{formatCurrency(orderTotal)}</p></Card>
      </div>

      <Card className="gap-0 overflow-visible py-0 sm:gap-0 sm:py-0">
        <CardHeader className="flex-row items-center justify-between border-b border-zinc-100 py-5">
          <div>
            <CardTitle className="text-base">Sipariş önerileri</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">Satış hızına göre hesaplanan miktarları düzenleyip seçili satırları dışa aktarabilirsiniz.</p>
          </div>
          <label className="flex shrink-0 items-center gap-2 text-sm text-zinc-600 md:hidden">
            <Checkbox checked={suggestions.length > 0 && selected.size === suggestions.length} onCheckedChange={(value) => toggleAll(value === true)} />
            Tümünü seç
          </label>
          <p className="hidden shrink-0 text-sm text-zinc-500 md:block">{selectedRows.length} / {suggestions.length} seçili</p>
        </CardHeader>
        <CardContent className="px-0">
          {tableRows.length === 0 ? (
            <div className="py-16 text-center">
              <Package className="mx-auto mb-3 h-9 w-9 text-zinc-300" />
              <p className="text-sm text-zinc-500">Bu ayarlara uyan sipariş önerisi bulunamadı.</p>
            </div>
          ) : (
            <>
              <table className="hidden w-full table-fixed md:table">
                <thead>
                  <tr>
                    <th className="sticky top-0 z-30 w-12 border-y border-zinc-200 bg-background/95 px-4 py-3 backdrop-blur">
                      <Checkbox
                        aria-label="Tüm önerileri seç"
                        checked={suggestions.length > 0 && selected.size === suggestions.length}
                        onCheckedChange={(value) => toggleAll(value === true)}
                      />
                    </th>
                    <th className="sticky top-0 z-30 border-y border-zinc-200 bg-background/95 px-2 py-3 text-left text-[11px] font-medium uppercase tracking-wider text-zinc-500 backdrop-blur">Ürün</th>
                    <th className="sticky top-0 z-30 w-24 border-y border-zinc-200 bg-background/95 px-3 py-3 text-right text-[11px] font-medium uppercase tracking-wider text-zinc-500 backdrop-blur">Stok</th>
                    <th className="sticky top-0 z-30 hidden w-40 border-y border-zinc-200 bg-background/95 px-3 py-3 text-right text-[11px] font-medium uppercase tracking-wider text-zinc-500 backdrop-blur lg:table-cell">Satış 30 / 60 / 90</th>
                    <th className="sticky top-0 z-30 w-24 border-y border-zinc-200 bg-background/95 px-3 py-3 text-right text-[11px] font-medium uppercase tracking-wider text-zinc-500 backdrop-blur">Kalan</th>
                    <th className="sticky top-0 z-30 w-36 border-y border-zinc-200 bg-background/95 px-3 py-3 text-right text-[11px] font-medium uppercase tracking-wider text-zinc-500 backdrop-blur">Sipariş</th>
                    <th className="sticky top-0 z-30 hidden w-32 border-y border-zinc-200 bg-background/95 px-4 py-3 text-right text-[11px] font-medium uppercase tracking-wider text-zinc-500 backdrop-blur xl:table-cell">Maliyet / Tutar</th>
                  </tr>
                </thead>
                <tbody>
                  {tableRows.map((item) => {
                    const product = productById.get(item.productId);
                    const lastSupplier = item.lastSupplierId ? supplierById.get(item.lastSupplierId)?.name || item.lastSupplierId : "Tedarikçi yok";
                    const detail = `${item.category || "Kategorisiz"} · Son alım ${item.lastPurchaseAt ? item.lastPurchaseAt.toLocaleDateString("tr-TR") : "tarih yok"} · ${lastSupplier}`;
                    return (
                      <tr key={item.productId} className={`group border-b border-zinc-100 transition-colors hover:bg-zinc-50/80 ${selected.has(item.productId) ? "bg-primary/5" : ""}`}>
                        <td className="px-4 py-3 align-top">
                          <Checkbox
                            aria-label={`${item.productName} ürününü seç`}
                            checked={selected.has(item.productId)}
                            onCheckedChange={(value) => setSelected((old) => {
                              const next = new Set(old);
                              value === true ? next.add(item.productId) : next.delete(item.productId);
                              return next;
                            })}
                          />
                        </td>
                        <td className="px-2 py-3 align-top">
                          <ProductPreview product={product}>
                            <div className="flex min-w-0 gap-3">
                              {product?.imageUrl ? (
                                <img src={product.imageUrl} alt="" className="h-10 w-10 shrink-0 rounded-lg border border-zinc-200 object-cover" referrerPolicy="no-referrer" />
                              ) : (
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-100">
                                  <Package className="h-4 w-4 text-zinc-400" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <Link href={`/products/${item.productId}`} className="block truncate text-[14px] font-medium text-zinc-900 hover:underline" title={item.productName}>{item.productName}</Link>
                                <p className="mt-0.5 truncate text-[11px] text-zinc-500" title={detail}>{detail}</p>
                                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                                  <Badge variant="outline" className={confidenceClasses[item.confidence]}>{confidenceLabels[item.confidence]} güven</Badge>
                                  <span className="text-[11px] text-zinc-500">{item.reasons.filter((reason) => reason !== "Düşük güven").join(" · ") || "Hedef gün açığı"}</span>
                                  {item.isOtherLastSupplier && <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-700">Başka tedarikçi</Badge>}
                                  {item.catalogNeedsRepair && <Badge variant="destructive">Onarım gerekli</Badge>}
                                  {item.isCostStale && <Badge variant="outline" className="text-zinc-500">Eski maliyet</Badge>}
                                  {item.lastUnitCost <= 0 && <Badge variant="destructive">Maliyet yok</Badge>}
                                </div>
                              </div>
                            </div>
                          </ProductPreview>
                        </td>
                        <td className="px-3 py-3 text-right align-top">
                          <p className={`text-[14px] font-medium tabular-nums ${item.isOutOfStock ? "text-red-600" : "text-zinc-900"}`}>{formatNumber(item.currentStock)} <span className="text-[11px] font-normal text-zinc-500">{item.unit}</span></p>
                          {item.childrenIncluded > 0 && <p className="mt-1 text-[11px] text-zinc-500">Kullanılabilir {formatNumber(item.effectiveStock)}</p>}
                        </td>
                        <td className="hidden px-3 py-3 text-right align-top lg:table-cell">
                          <p className="text-[13px] font-medium tabular-nums text-zinc-800">{formatNumber(item.q30)} / {formatNumber(item.q60)} / {formatNumber(item.q90)}</p>
                          <p className="mt-1 text-[11px] tabular-nums text-zinc-500">{item.tx30} / {item.tx60} / {item.tx90} işlem</p>
                        </td>
                        <td className="px-3 py-3 text-right align-top">
                          <Badge variant="outline" className={coverBadgeClasses(item.daysCover)}>{item.daysCover === null ? "—" : `${formatNumber(item.daysCover, 1)} gün`}</Badge>
                        </td>
                        <td className="px-3 py-3 text-right align-top">
                          <div className="relative ml-auto w-28">
                            <Input
                              className="h-9 pr-11 text-right font-semibold tabular-nums"
                              type="number"
                              min={0}
                              step={item.unit === "kg" ? 0.01 : 1}
                              value={item.orderQuantity}
                              onChange={(event) => setQuantities((old) => ({ ...old, [item.productId]: Math.max(0, Number(event.target.value) || 0) }))}
                            />
                            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-zinc-500">{item.unit}</span>
                          </div>
                        </td>
                        <td className="hidden px-4 py-3 text-right align-top xl:table-cell">
                          <p className="text-[11px] tabular-nums text-zinc-500">Birim {formatCurrency(item.lastUnitCost)}</p>
                          <p className="mt-1 text-[13px] font-semibold tabular-nums text-zinc-900">{formatCurrency(item.orderQuantity * item.lastUnitCost)}</p>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="space-y-3 p-3 md:hidden">
                {tableRows.map((item) => {
                  const product = productById.get(item.productId);
                  return (
                    <div key={item.productId} className={`rounded-xl border p-4 ${selected.has(item.productId) ? "border-primary/30 bg-primary/5" : "border-zinc-200 bg-card"}`}>
                      <div className="flex items-start gap-3">
                        <Checkbox
                          className="mt-2"
                          aria-label={`${item.productName} ürününü seç`}
                          checked={selected.has(item.productId)}
                          onCheckedChange={(value) => setSelected((old) => {
                            const next = new Set(old);
                            value === true ? next.add(item.productId) : next.delete(item.productId);
                            return next;
                          })}
                        />
                        {product?.imageUrl ? (
                          <img src={product.imageUrl} alt="" className="h-11 w-11 shrink-0 rounded-lg border border-zinc-200 object-cover" referrerPolicy="no-referrer" />
                        ) : (
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-100"><Package className="h-4 w-4 text-zinc-400" /></div>
                        )}
                        <div className="min-w-0 flex-1">
                          <Link href={`/products/${item.productId}`} className="block text-sm font-semibold text-zinc-900 hover:underline">{item.productName}</Link>
                          <p className="mt-0.5 text-[11px] text-zinc-500">{item.category || "Kategorisiz"} · {item.lastPurchaseAt ? item.lastPurchaseAt.toLocaleDateString("tr-TR") : "Alım tarihi yok"}</p>
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-1">
                        <Badge variant="outline" className={confidenceClasses[item.confidence]}>{confidenceLabels[item.confidence]} güven</Badge>
                        <span className="text-[11px] text-zinc-500">{item.reasons.filter((reason) => reason !== "Düşük güven").join(" · ") || "Hedef gün açığı"}</span>
                        {item.isOtherLastSupplier && <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-700">Başka tedarikçi</Badge>}
                        {item.catalogNeedsRepair && <Badge variant="destructive">Onarım gerekli</Badge>}
                        {item.isCostStale && <Badge variant="outline">Eski maliyet</Badge>}
                        {item.lastUnitCost <= 0 && <Badge variant="destructive">Maliyet yok</Badge>}
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-zinc-200 bg-zinc-200">
                        <div className="bg-zinc-50 p-2.5"><p className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">Stok</p><p className={`mt-1 text-sm font-semibold tabular-nums ${item.isOutOfStock ? "text-red-600" : "text-zinc-900"}`}>{formatNumber(item.currentStock)} {item.unit}</p></div>
                        <div className="bg-zinc-50 p-2.5"><p className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">Kalan</p><Badge variant="outline" className={`mt-1 ${coverBadgeClasses(item.daysCover)}`}>{item.daysCover === null ? "—" : `${formatNumber(item.daysCover, 1)} gün`}</Badge></div>
                        <div className="bg-zinc-50 p-2.5"><p className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">Satış 30 / 60 / 90</p><p className="mt-1 text-xs font-medium tabular-nums text-zinc-800">{formatNumber(item.q30)} / {formatNumber(item.q60)} / {formatNumber(item.q90)}</p></div>
                        <div className="bg-zinc-50 p-2.5 text-right"><p className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">Tahmini Tutar</p><p className="mt-1 text-sm font-semibold tabular-nums text-zinc-900">{formatCurrency(item.orderQuantity * item.lastUnitCost)}</p></div>
                      </div>

                      <div className="mt-3 flex items-end justify-between gap-3">
                        <div><p className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">Birim maliyet</p><p className="mt-1 text-xs text-zinc-700">{formatCurrency(item.lastUnitCost)}</p></div>
                        <div className="relative w-36">
                          <Label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-zinc-500">Sipariş miktarı</Label>
                          <Input
                            className="h-10 pr-12 text-right font-semibold tabular-nums"
                            type="number"
                            min={0}
                            step={item.unit === "kg" ? 0.01 : 1}
                            value={item.orderQuantity}
                            onChange={(event) => setQuantities((old) => ({ ...old, [item.productId]: Math.max(0, Number(event.target.value) || 0) }))}
                          />
                          <span className="pointer-events-none absolute bottom-2.5 right-3 text-[11px] text-zinc-500">{item.unit}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Alert><PackageCheck /><AlertTitle>Salt okunur ilk sürüm</AlertTitle><AlertDescription>Bu liste stok, borç veya satın alma kaydı oluşturmaz. Filtre ve miktar değişiklikleri yalnızca tarayıcıda hesaplanır ve ek Firestore okuması/yazımı yapmaz.</AlertDescription></Alert>
    </div>
  );
}
