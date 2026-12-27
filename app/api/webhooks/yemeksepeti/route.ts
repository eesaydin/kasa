import { NextRequest, NextResponse } from "next/server";
import { normalizeYemeksepetiOrder } from "@/lib/online-orders/yemeksepeti";
import { jsonError } from "@/lib/server/api-errors";
import { getAdminDb } from "@/lib/server/firebase-admin";
import { receiveOrder } from "@/lib/server/online-orders";
import { getYemeksepetiConfig, isAuthenticWebhook, isForVendor } from "@/lib/server/yemeksepeti-client";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 1_000_000;

/** Yemeksepeti hazırlanan ve iptal edilen siparişleri buraya bildirir. Hata yanıtında 5 kez yeniden dener. */
export async function POST(request: NextRequest) {
  const config = getYemeksepetiConfig();
  if (!config?.webhookSecret) return jsonError(404, "Not found");
  if (Number(request.headers.get("content-length") || 0) > MAX_BODY_BYTES) return jsonError(413, "Payload too large");

  // İmza, gövdenin ayrıştırılmamış haline göre hesaplanır.
  const rawBody = Buffer.from(await request.arrayBuffer());
  if (!isAuthenticWebhook(config.webhookSecret, rawBody, request.headers)) return jsonError(401, "Invalid signature");

  let payload: any;
  try {
    payload = JSON.parse(rawBody.toString("utf8"));
  } catch {
    return jsonError(400, "Invalid JSON");
  }

  // Bizi ilgilendirmeyen bildirimler yeniden gönderilmesin diye başarılı yanıtlanır.
  const order = isForVendor(payload, config.vendorId) ? normalizeYemeksepetiOrder(payload) : null;
  if (!order) return NextResponse.json({ ok: true, result: "ignored" });

  try {
    return NextResponse.json({ ok: true, result: await receiveOrder(getAdminDb(), order) });
  } catch (error) {
    console.error("Yemeksepeti order failed:", order.packageId, error);
    return jsonError(500, "Order could not be processed");
  }
}
