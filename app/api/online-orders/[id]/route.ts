import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, requireActiveUser } from "@/lib/server/firebase-admin";
import { jsonError, onlineOrderErrorResponse } from "@/lib/server/api-errors";
import { applyOrderAction, type Approval, type OrderAction } from "@/lib/server/online-orders";

export const runtime = "nodejs";

function parseApproval(body: any): Approval | null {
  const net = Number(Number(body.net).toFixed(2));
  if (typeof body.contentKey !== "string" || !Array.isArray(body.lines) || body.lines.length === 0) return null;
  if (!Number.isFinite(net) || net <= 0) return null;

  const lines: Approval["lines"] = [];
  for (const line of body.lines) {
    const quantity = Number(Number(line?.quantity).toFixed(3));
    if (typeof line?.productId !== "string" || !/^[^/]+$/.test(line.productId)) return null;
    if (!Number.isFinite(quantity) || quantity <= 0) return null;
    lines.push({ productId: line.productId, quantity });
  }
  return { contentKey: body.contentKey, lines, net };
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireActiveUser(request.headers.get("authorization"));
    const { id } = await params;
    const body = await request.json().catch(() => null);

    let input: OrderAction;
    if (body?.action === "approve") {
      const approval = parseApproval(body);
      if (!approval) return jsonError(400, "Ürün, miktar veya tutar geçersiz");
      input = { action: "approve", ...approval };
    } else if (body?.action === "dismiss" || body?.action === "acknowledge") {
      input = { action: body.action };
    } else {
      return jsonError(400, "Geçersiz işlem");
    }
    if (!/^[\w-]+$/.test(id)) return jsonError(400, "Geçersiz sipariş");

    await applyOrderAction(getAdminDb(), id, input, user.uid);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return onlineOrderErrorResponse(error);
  }
}
