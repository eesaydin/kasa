import type { OnlinePlatform } from "@/lib/online-orders/platforms"

/** Platform renkleri; Satışlar sayfasındaki kanal rozetleriyle aynı tonlar */
export const PLATFORM_STYLES: Record<OnlinePlatform, { badge: string; icon: string; ping: string; dot: string }> = {
  trendyol: {
    badge: "border-orange-100 bg-orange-50 text-orange-700",
    icon: "border-orange-100 bg-orange-50 text-orange-600",
    ping: "bg-orange-400",
    dot: "bg-orange-500",
  },
  yemeksepeti: {
    badge: "border-pink-100 bg-pink-50 text-pink-700",
    icon: "border-pink-100 bg-pink-50 text-pink-600",
    ping: "bg-pink-400",
    dot: "bg-pink-500",
  },
}
