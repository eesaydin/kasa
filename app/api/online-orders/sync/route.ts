import { NextRequest, NextResponse } from "next/server";
import { PLATFORMS, type OnlinePlatform } from "@/lib/online-orders/platforms";
import { normalizeTgoPackage } from "@/lib/online-orders/trendyol";
import { normalizeYemeksepetiOrder } from "@/lib/online-orders/yemeksepeti";
import { onlineOrderErrorResponse } from "@/lib/server/api-errors";
import { getAdminDb, requireActiveUser } from "@/lib/server/firebase-admin";
import { listOpenOrders, syncOrders, takeCancellations } from "@/lib/server/online-orders";
import { PlatformApiError } from "@/lib/server/platform-api-error";
import { fetchTgoPackages, getTgoConfig } from "@/lib/server/tgo-client";
import { fetchYemeksepetiOrders, getYemeksepetiConfig } from "@/lib/server/yemeksepeti-client";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Bildirim adresi çalışırken sorgu yalnızca yedektir; platformu yormamak için seyrek yapılır. */
const BACKUP_INTERVAL_MS = 5 * 60_000;

export async function POST(request: NextRequest) {
  try {
    await requireActiveUser(request.headers.get("authorization"));

    const tgo = getTgoConfig();
    const yemeksepeti = getYemeksepetiConfig();
    if (!tgo && !yemeksepeti) return NextResponse.json({ configured: false });

    const db = getAdminDb();
    const errors: string[] = [];
    // Bir platforma ulaşılamasa da diğeri ve daha önce gelen siparişler etkilenmesin.
    const attempt = async (platform: OnlinePlatform, run: () => Promise<number>) => {
      try {
        return await run();
      } catch (error) {
        console.error(`${PLATFORMS[platform].label} sync failed:`, error);
        errors.push(error instanceof PlatformApiError ? error.message : `${PLATFORMS[platform].label} siparişleri alınamadı.`);
        return 0;
      }
    };

    const cancelled = await Promise.all([
      tgo ? attempt("trendyol", async () =>
        (await syncOrders(db, "trendyol", async (since, now) =>
          (await fetchTgoPackages(tgo, since)).map((raw) => normalizeTgoPackage(raw, now))
        )).cancelled
      ) : 0,
      yemeksepeti?.webhookSecret ? attempt("yemeksepeti", () => takeCancellations(db, "yemeksepeti")) : 0,
      yemeksepeti?.api ? attempt("yemeksepeti", async () =>
        (await syncOrders(db, "yemeksepeti", async (since, now) =>
          (await fetchYemeksepetiOrders(yemeksepeti.api!, since, now)).map((raw) => normalizeYemeksepetiOrder(raw, now)),
          undefined, yemeksepeti.webhookSecret ? BACKUP_INTERVAL_MS : undefined
        )).cancelled
      ) : 0,
    ]);

    return NextResponse.json({
      configured: true,
      cancelled: cancelled.reduce((sum, count) => sum + count, 0),
      error: errors.length > 0 ? Array.from(new Set(errors)).join(" ") : null,
      orders: await listOpenOrders(db),
    });
  } catch (error) {
    return onlineOrderErrorResponse(error);
  }
}
