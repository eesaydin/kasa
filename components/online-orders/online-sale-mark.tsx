import { Zap } from "lucide-react"

/** Satışın elle girilmediğini, platformdan otomatik geldiğini gösteren küçük işaret */
export function OnlineSaleMark({ orderNumber, className = "" }: { orderNumber?: string | null; className?: string }) {
  if (!orderNumber) return null
  const label = `Platformdan otomatik geldi · Sipariş ${orderNumber}`
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`inline-flex h-[18px] w-[18px] flex-shrink-0 items-center justify-center rounded-full bg-orange-500 text-white shadow-sm ring-2 ring-orange-100 ${className}`}
    >
      <Zap className="h-2.5 w-2.5 fill-current" strokeWidth={1.5} />
    </span>
  )
}
