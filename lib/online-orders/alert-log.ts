import { onlineOrdersRequest } from "./api"

// Sipariş sesinin neden geciktiğini bulmak için, her ekran ne yaptığını hafızasında tutar.
// Yalnızca bir uyarı (sipariş veya deneme) olduğunda sunucuya gönderilir.

export interface AlertEvent {
  at: number
  event: string
  visible: boolean
  focused: boolean
  [detail: string]: string | number | boolean | null
}

const MAX_EVENTS = 300
/** Uyarıdan sonra ekranda olanlar da (sekmeye dönüş, sesin gerçekten başlaması) bu süre boyunca eklenir */
const FOLLOW_MS = 15 * 60_000
const SEND_DELAY_MS = 4000

/** Her sekme ayrı bir ekrandır; yenilenince değişir */
const screenId = Math.random().toString(36).slice(2, 10)
let events: AlertEvent[] = []
let alert: { id: string; at: number } | null = null
let sendTimer: number | undefined
let started = false

export function recordAlertEvent(event: string, details: Record<string, string | number | boolean | null> = {}) {
  events.push({ at: Date.now(), event, visible: !document.hidden, focused: document.hasFocus(), ...details })
  events = events.slice(-MAX_EVENTS)
  if (alert && Date.now() - alert.at < FOLLOW_MS) scheduleSend()
}

function scheduleSend() {
  if (sendTimer !== undefined) return
  sendTimer = window.setTimeout(() => {
    sendTimer = undefined
    if (!alert) return
    // Kayıt gönderilemezse sipariş akışı etkilenmesin; bir sonraki olayda yeniden denenir.
    onlineOrdersRequest("/alert-log", { alertId: alert.id, screenId, events }).catch(() => {})
  }, SEND_DELAY_MS)
}

/** Bu andan sonra kayıtlar sunucuya gönderilir. */
export function startAlertLog(id: string) {
  alert = { id, at: Date.now() }
  recordAlertEvent("alert", { id })
}

/** Sekmenin öne gelmesi, arkaya geçmesi ve tarayıcı tarafından uyutulması */
export function watchScreen() {
  if (started) return
  started = true
  recordAlertEvent("page-loaded", { discarded: (document as { wasDiscarded?: boolean }).wasDiscarded ?? null })
  document.addEventListener("visibilitychange", () => recordAlertEvent(document.hidden ? "tab-hidden" : "tab-visible"))
  document.addEventListener("freeze", () => recordAlertEvent("tab-frozen"))
  document.addEventListener("resume", () => recordAlertEvent("tab-resumed"))
  window.addEventListener("focus", () => recordAlertEvent("window-focus"))
  window.addEventListener("blur", () => recordAlertEvent("window-blur"))
  window.addEventListener("online", () => recordAlertEvent("online"))
  window.addEventListener("offline", () => recordAlertEvent("offline"))
}
