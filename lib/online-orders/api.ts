import { auth } from "@/lib/firebase/config"

/** Online sipariş uçlarına, oturumdaki kullanıcının kimliğiyle istek atar. */
export async function onlineOrdersRequest<T>(path = "", body?: unknown): Promise<T> {
  const token = await auth.currentUser?.getIdToken()
  if (!token) throw new Error("Oturum bulunamadı")

  const response = await fetch(`/api/online-orders${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new Error(data?.error || "Online siparişlere ulaşılamadı")
  return data as T
}
