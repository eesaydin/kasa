import { auth } from "@/lib/firebase/config"

async function request<T>(url: string, body: unknown, failure: string): Promise<T> {
  const token = await auth.currentUser?.getIdToken()
  if (!token) throw new Error("Oturum bulunamadı")

  const response = await fetch(url, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new Error(data?.error || failure)
  return data as T
}

/** Online sipariş uçlarına, oturumdaki kullanıcının kimliğiyle istek atar. */
export const onlineOrdersRequest = <T>(path = "", body?: unknown) =>
  request<T>(`/api/online-orders${path}`, body, "Online siparişlere ulaşılamadı")

/** Ürünlerin platformlardaki satış durumunu okur ve değiştirir. */
export const onlineListingsRequest = <T>(body: unknown) =>
  request<T>("/api/online-listings", body, "Platforma ulaşılamadı")
