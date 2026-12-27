import { NextResponse } from "next/server";
import { AuthError } from "@/lib/server/firebase-admin";
import { OrderActionError } from "@/lib/server/online-orders";

export const jsonError = (status: number, error: string) => NextResponse.json({ error }, { status });

export function onlineOrderErrorResponse(error: unknown) {
  if (error instanceof AuthError) return jsonError(error.status, error.message);
  if (error instanceof OrderActionError) return jsonError(409, error.message);

  console.error("Online orders error:", error);
  return jsonError(500, "Online siparişler işlenemedi");
}
