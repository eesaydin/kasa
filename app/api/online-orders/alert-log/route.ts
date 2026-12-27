import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { jsonError, onlineOrderErrorResponse } from "@/lib/server/api-errors";
import { getAdminDb, requireActiveUser } from "@/lib/server/firebase-admin";

export const runtime = "nodejs";

const MAX_EVENTS = 300;
const MAX_LENGTH = 150_000;

/** Bir ekranın sipariş uyarısı sırasında yaptıkları; aynı uyarı için sonraki gönderim öncekinin yerine geçer. */
export async function POST(request: NextRequest) {
  try {
    const user = await requireActiveUser(request.headers.get("authorization"));
    const body = await request.json().catch(() => null);
    const isId = (value: unknown): value is string => typeof value === "string" && /^[\w-]{1,100}$/.test(value);
    if (!isId(body?.alertId) || !isId(body?.screenId) || !Array.isArray(body.events) || body.events.length > MAX_EVENTS) {
      return jsonError(400, "Kayıt geçersiz");
    }
    // Metin olarak saklanır: istemciden gelen alanlar veritabanı yapısını etkilemesin.
    const events = JSON.stringify(body.events);
    if (events.length > MAX_LENGTH) return jsonError(400, "Kayıt çok uzun");

    await getAdminDb().collection("online_order_alert_logs").doc(`${body.alertId}_${body.screenId}`).set({
      alertId: body.alertId,
      screenId: body.screenId,
      userId: user.uid,
      userAgent: (request.headers.get("user-agent") || "").slice(0, 300),
      events,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return onlineOrderErrorResponse(error);
  }
}
