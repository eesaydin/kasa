import { NextRequest, NextResponse } from "next/server";
import type { ListingChange } from "@/lib/online-listings/core";
import type { OnlinePlatform } from "@/lib/online-orders/platforms";
import { jsonError, onlineOrderErrorResponse } from "@/lib/server/api-errors";
import { getAdminDb, requireActiveUser } from "@/lib/server/firebase-admin";
import { OnlineListings } from "@/lib/server/online-listings";
import { getTgoConfig } from "@/lib/server/tgo-client";
import { createTgoListingClient } from "@/lib/server/tgo-listings";
import { getYemeksepetiConfig } from "@/lib/server/yemeksepeti-client";
import { createYemeksepetiListingClient } from "@/lib/server/yemeksepeti-listings";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_PRODUCTS = 50;

// Aynı sunucuda art arda gelen istekler ürün listesini yeniden indirmesin.
const services = new Map<OnlinePlatform, OnlineListings>();

function serviceFor(platform: unknown): OnlineListings | null {
  if (platform !== "trendyol" && platform !== "yemeksepeti") return null;
  const existing = services.get(platform);
  if (existing) return existing;

  const tgo = platform === "trendyol" ? getTgoConfig() : null;
  const yemeksepeti = platform === "yemeksepeti" ? getYemeksepetiConfig()?.api : null;
  const client = tgo ? createTgoListingClient(tgo) : yemeksepeti ? createYemeksepetiListingClient(yemeksepeti) : null;
  if (!client) return null;

  const service = new OnlineListings(getAdminDb(), platform, client);
  services.set(platform, service);
  return service;
}

const isId = (value: unknown): value is string => typeof value === "string" && /^[^/]{1,200}$/.test(value);

export async function POST(request: NextRequest) {
  try {
    const user = await requireActiveUser(request.headers.get("authorization"));
    const body = await request.json().catch(() => null);
    const service = serviceFor(body?.platform);
    if (!service) return NextResponse.json({ configured: false });

    if (body.action === "status") {
      if (!Array.isArray(body.productIds) || body.productIds.length > MAX_PRODUCTS || !body.productIds.every(isId)) {
        return jsonError(400, "Ürün listesi geçersiz");
      }
      return NextResponse.json({ configured: true, products: await service.status(body.productIds) });
    }

    if (body.action === "change") {
      const valid = Array.isArray(body.changes) && body.changes.length > 0 && body.changes.length <= MAX_PRODUCTS
        && body.changes.every((change: any) => isId(change?.productId) && typeof change.onSale === "boolean");
      if (!valid) return jsonError(400, "Değişiklik geçersiz");
      const changes: ListingChange[] = body.changes.map((change: any) => ({
        productId: change.productId, platform: service.platform, onSale: change.onSale,
      }));
      return NextResponse.json({ configured: true, results: await service.change(changes, user.uid) });
    }

    if (!isId(body.productId)) return jsonError(400, "Ürün geçersiz");
    if (body.action === "candidates") {
      return NextResponse.json({ configured: true, ...(await service.candidates(body.productId, String(body.query || "").trim().slice(0, 200))) });
    }
    if (body.action === "link") {
      if (body.key !== null && body.key !== undefined && typeof body.key !== "string") return jsonError(400, "Eşleştirme geçersiz");
      return NextResponse.json({ configured: true, state: await service.link(body.productId, body.key, user.uid) });
    }
    return jsonError(400, "Geçersiz işlem");
  } catch (error) {
    return onlineOrderErrorResponse(error);
  }
}
