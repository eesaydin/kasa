// Gerçek sipariş beklemeden sesi denemek için: süresi dolunca, sıradaki sipariş sorgusu yeni sipariş gelmiş gibi davranır.
// Yalnızca bu sekmeyi etkiler; platforma ve satışlara bir şey yazılmaz.

const DUE_KEY = "orderAlertTestDue"

export function scheduleAlertTest(delayMs: number) {
  sessionStorage.setItem(DUE_KEY, String(Date.now() + delayMs))
}

export const cancelAlertTest = () => sessionStorage.removeItem(DUE_KEY)
export const pendingAlertTest = () => Number(sessionStorage.getItem(DUE_KEY)) || null

/** Zamanı gelmiş denemeyi bir kez verir */
export function takeAlertTest(): number | null {
  const due = pendingAlertTest()
  if (!due || due > Date.now()) return null
  cancelAlertTest()
  return due
}
