"use client";

import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import { ListingSwitches, type ListedProduct } from "@/components/online-listings/listing-switches";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { fetchListingStates, LISTING_PLATFORMS } from "@/hooks/use-online-listings";
import { canBeReopened, type ProductListings } from "@/lib/online-listings/core";

type Reason = "depleted" | "restocked" | "manage";

interface OnlineListingsContextValue {
  /** Satışla stoğu biten ürünleri uyarır, satışa kapatma seçeneği sunar */
  notifyDepleted: (products: ListedProduct[]) => void;
  /** Stoğu artan ürünlerden bir platformda kapalı olan varsa açma seçeneği sunar */
  notifyRestocked: (products: ListedProduct[]) => void;
  manageListings: (product: ListedProduct) => void;
}

const TEXTS: Record<Reason, { title: string; description: string }> = {
  depleted: { title: "Stok tükendi", description: "Online satışı buradan kapatabilirsiniz. Getir'i kendi panelinden kapatmayı unutmayın." },
  restocked: { title: "Online satışa açılsın mı?", description: "Stok eklediğiniz bu ürünler bir platformda satışa kapalı." },
  manage: { title: "Online satış", description: "Ürünü platformlarda satışa açın veya kapatın." },
};

const OnlineListingsContext = createContext<OnlineListingsContextValue | undefined>(undefined);

export function OnlineListingsProvider({ children }: { children: React.ReactNode }) {
  const [dialog, setDialog] = useState<{ reason: Reason; products: ListedProduct[] } | null>(null);

  const notifyDepleted = useCallback((products: ListedProduct[]) => {
    if (products.length > 0) setDialog({ reason: "depleted", products });
  }, []);

  const manageListings = useCallback((product: ListedProduct) => setDialog({ reason: "manage", products: [product] }), []);

  const notifyRestocked = useCallback(async (products: ListedProduct[]) => {
    if (products.length === 0) return;
    const ids = products.map((product) => product.id);
    const listings: Record<string, ProductListings> = {};
    await Promise.all(LISTING_PLATFORMS.map(async (platform) => {
      // Stok girişi tamamlandı; platforma ulaşılamaması kullanıcıyı durdurmasın.
      const states = await fetchListingStates(platform, ids).catch(() => null);
      Object.entries(states ?? {}).forEach(([id, state]) => {
        listings[id] = { ...listings[id], [platform]: state };
      });
    }));
    const closed = products.filter((product) => canBeReopened(listings[product.id]));
    // Bu arada başka bir pencere açıldıysa onun yerine geçme.
    if (closed.length > 0) setDialog((current) => current ?? { reason: "restocked", products: closed });
  }, []);

  const value = useMemo(() => ({ notifyDepleted, notifyRestocked, manageListings }), [notifyDepleted, notifyRestocked, manageListings]);
  const texts = dialog && TEXTS[dialog.reason];

  return (
    <OnlineListingsContext.Provider value={value}>
      {children}
      {dialog && texts && (
        <Dialog open onOpenChange={(open) => !open && setDialog(null)}>
          <DialogContent
            showCloseButton={false}
            // Uyarı, yanlışlıkla dışarı dokununca okunmadan kaybolmasın.
            onInteractOutside={(event) => dialog.reason === "depleted" && event.preventDefault()}
            // ESC yalnızca bu pencereyi kapatsın; kasadaki "sepeti temizle" kısayoluna ulaşmasın.
            onEscapeKeyDown={(event) => event.stopPropagation()}
            className="flex max-h-[88dvh] w-[calc(100%-1.5rem)] flex-col gap-0 overflow-hidden rounded-xl border border-zinc-200 bg-white p-0 font-sans text-zinc-900 sm:max-w-[480px]"
          >
            <header className="flex flex-shrink-0 items-start justify-between gap-4 border-b border-zinc-200 px-5 py-4">
              <div className="min-w-0">
                <DialogTitle className="flex items-center gap-2 text-[18px] font-semibold leading-tight tracking-tight">
                  {dialog.reason === "depleted" && <AlertTriangle className="h-4 w-4 flex-shrink-0 text-red-600" />}
                  {texts.title}
                </DialogTitle>
                <DialogDescription className="mt-1 text-[13px] text-zinc-500">
                  {dialog.reason === "manage" ? dialog.products[0].name : texts.description}
                </DialogDescription>
              </div>
              <button
                type="button"
                onClick={() => setDialog(null)}
                aria-label="Kapat"
                className="-mr-2 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-900"
              >
                <X className="h-4 w-4" />
              </button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              <ListingSwitches products={dialog.products} showNames={dialog.reason !== "manage"} />
            </div>
            <footer className="flex flex-shrink-0 justify-end border-t border-zinc-200 px-5 py-3">
              <button type="button" onClick={() => setDialog(null)} className="h-10 rounded-lg bg-zinc-900 px-5 text-[13px] font-medium text-white shadow-sm transition-colors hover:bg-zinc-800">
                Tamam
              </button>
            </footer>
          </DialogContent>
        </Dialog>
      )}
    </OnlineListingsContext.Provider>
  );
}

export function useOnlineListingsDialog() {
  const context = useContext(OnlineListingsContext);
  if (!context) throw new Error("useOnlineListingsDialog must be used within OnlineListingsProvider");
  return context;
}
