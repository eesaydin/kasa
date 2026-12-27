"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { OrderModal } from "@/components/online-orders/order-modal";
import { OrderNotifications } from "@/components/online-orders/order-notifications";
import type { ListedProduct } from "@/components/online-listings/listing-switches";
import { useAuth } from "@/contexts/auth-context";
import { useOnlineListingsDialog } from "@/contexts/online-listings-context";
import { useSessionLock } from "@/contexts/session-lock-context";
import { useToast } from "@/hooks/use-toast";
import { recordAlertEvent, startAlertLog, watchScreen } from "@/lib/online-orders/alert-log";
import { takeAlertTest } from "@/lib/online-orders/alert-test";
import { onlineOrdersRequest } from "@/lib/online-orders/api";
import { playOrderChime, unlockOrderChime } from "@/lib/online-orders/chime";
import { hasNewPendingOrder, type OnlineOrder } from "@/lib/online-orders/core";
import { PLATFORMS } from "@/lib/online-orders/platforms";

const POLL_INTERVAL_MS = 60_000;
/** Kısa kesintilerde kasayı rahatsız etmemek için, uyarı ancak art arda bu kadar hatadan sonra çıkar */
const FAILURES_BEFORE_WARNING = 3;

interface SyncResponse {
  configured: boolean;
  cancelled?: number;
  error?: string | null;
  orders?: OnlineOrder[];
}

interface OnlineOrdersContextValue {
  /** Kullanıcının onayını veya kontrolünü bekleyen siparişler, eskiden yeniye */
  orders: OnlineOrder[];
  /** Bağlantı uzun süredir kurulamıyorsa nedeni */
  connectionError: string | null;
  openOrder: (id: string) => void;
  modalOpen: boolean;
  /** Bildirimler üst çubuktaki düğmeye küçültüldü mü */
  minimized: boolean;
  setMinimized: (minimized: boolean) => void;
  /** Bir sipariş satışları değiştirdiğinde artar */
  salesRevision: number;
}

const OnlineOrdersContext = createContext<OnlineOrdersContextValue | undefined>(undefined);

export function OnlineOrdersProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const { notifyDepleted } = useOnlineListingsDialog();
  const [orders, setOrders] = useState<OnlineOrder[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [minimized, setMinimized] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [salesRevision, setSalesRevision] = useState(0);
  const configuredRef = useRef(true);
  // Kasada kartlar sepet toplamını ve ödeme düğmesini kapatır; orada üst çubuktaki düğme kullanılır.
  const onPos = usePathname() === "/pos";
  const onPosRef = useRef(onPos);
  const failuresRef = useRef(0);
  /** İlk liste gelene kadar null: sayfa yenilenince bekleyen siparişler yeniden çalmasın */
  const knownIdsRef = useRef<Set<string> | null>(null);
  // Bir işlemden önce başlamış eşitlemenin eski listesi, işlenmiş siparişi geri getirmesin.
  const versionRef = useRef(0);

  const { isLocked } = useSessionLock();
  useEffect(() => {
    watchScreen();
  }, []);
  useEffect(() => {
    recordAlertEvent(isLocked ? "pin-locked" : "pin-unlocked");
  }, [isLocked]);

  const sync = useCallback(async () => {
    const version = ++versionRef.current;
    recordAlertEvent("poll-start", { version });
    let error: string | null = null;
    try {
      const result = await onlineOrdersRequest<SyncResponse>("/sync", {});
      configuredRef.current = result.configured;
      error = result.error ?? null;
      recordAlertEvent("poll-end", { version, orders: result.orders?.length ?? 0, stale: version !== versionRef.current, error });

      const testDue = takeAlertTest();
      if (testDue) {
        startAlertLog(`test-${testDue}`);
        playOrderChime();
        toast({ title: "Deneme bildirimi", description: `${new Date().toLocaleTimeString("tr-TR")} itibarıyla ses istendi. Ses kaçta çaldı?` });
      }

      if (result.cancelled) {
        toast({ title: "Online sipariş iptal edildi", description: `${result.cancelled} sipariş iptal oldu, varsa satışı ve stoğu geri alındı.` });
        setSalesRevision((current) => current + 1);
      }
      if (version === versionRef.current) {
        const next = result.orders ?? [];
        if (next.some((order) => !knownIdsRef.current?.has(order.id))) setMinimized(onPosRef.current);
        if (hasNewPendingOrder(knownIdsRef.current, next)) {
          startAlertLog(next.find((order) => order.state === "pending" && !knownIdsRef.current?.has(order.id))!.id);
          playOrderChime();
        }
        knownIdsRef.current = new Set(next.map((order) => order.id));
        setOrders(next);
      }
    } catch (requestError) {
      error = requestError instanceof Error ? requestError.message : "Online siparişlere ulaşılamadı";
      recordAlertEvent("poll-failed", { version, error });
    }
    failuresRef.current = error ? failuresRef.current + 1 : 0;
    setConnectionError(failuresRef.current >= FAILURES_BEFORE_WARNING ? error : null);
  }, [toast]);

  useEffect(() => {
    onPosRef.current = onPos;
    setMinimized(onPos);
  }, [onPos]);

  useEffect(() => {
    if (!user) {
      setOrders([]);
      setOpenId(null);
      return;
    }
    configuredRef.current = true;
    const run = () => {
      if (configuredRef.current && navigator.onLine) sync();
    };
    run();
    const timer = window.setInterval(run, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [user, sync]);

  useEffect(() => {
    const events = ["click", "keydown"] as const;
    events.forEach((event) => window.addEventListener(event, unlockOrderChime));
    return () => events.forEach((event) => window.removeEventListener(event, unlockOrderChime));
  }, []);

  const openedOrder = orders.find((order) => order.id === openId) ?? null;

  useEffect(() => {
    if (!openId || openedOrder) return;
    // Modal açıkken sipariş iptal oldu veya başka bir cihazdan işlendi.
    setOpenId(null);
    toast({ title: "Sipariş artık beklemiyor", description: "İptal edildi veya başka bir ekrandan işlendi." });
  }, [openId, openedOrder, toast]);

  const act = useCallback(
    async (order: OnlineOrder, body: Record<string, unknown>, depleted: ListedProduct[] = []) => {
      try {
        await onlineOrdersRequest(`/${order.id}`, body);
      } catch (error) {
        sync();
        throw error;
      }
      versionRef.current += 1;
      setOpenId(null);
      setOrders((current) => current.filter((item) => item.id !== order.id));
      if (body.action === "approve") {
        setSalesRevision((current) => current + 1);
        toast({ title: "Satışa eklendi", description: `${PLATFORMS[order.platform].shortLabel} siparişi ${order.orderNumber}` });
        notifyDepleted(depleted);
      }
    },
    [sync, toast, notifyDepleted]
  );

  const value = useMemo(
    () => ({ orders, connectionError, openOrder: setOpenId, modalOpen: openedOrder !== null, minimized, setMinimized, salesRevision }),
    [orders, connectionError, openedOrder, minimized, salesRevision]
  );

  return (
    <OnlineOrdersContext.Provider value={value}>
      {children}
      <OrderNotifications />
      {openedOrder && (
        <OrderModal
          key={`${openedOrder.id}#${openedOrder.contentKey}`}
          order={openedOrder}
          onClose={() => setOpenId(null)}
          onAction={(body, depleted) => act(openedOrder, body, depleted)}
        />
      )}
    </OnlineOrdersContext.Provider>
  );
}

export function useOnlineOrders() {
  const context = useContext(OnlineOrdersContext);
  if (!context) throw new Error("useOnlineOrders must be used within OnlineOrdersProvider");
  return context;
}
