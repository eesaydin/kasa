"use client"

import { useEffect, useState } from "react"
import { WifiOff, Wifi, Cloud, CloudOff, CheckCircle2, Loader2 } from "lucide-react"
import { useOnlineStatus } from "@/hooks/use-online-status"
import { useSyncStatus } from "@/hooks/use-sync-status"
import { useToast } from "@/hooks/use-toast"

interface OfflineIndicatorProps {
  showWhenOnline?: boolean // Show indicator even when online (for sync status)
  position?: "top" | "bottom" // Position of the indicator
}

export function OfflineIndicator({
  showWhenOnline = false,
  position = "top"
}: OfflineIndicatorProps) {
  const { isOnline } = useOnlineStatus()
  const { hasPendingWrites, isSyncing, isSynced } = useSyncStatus()
  const { toast } = useToast()
  const [previousOnlineState, setPreviousOnlineState] = useState(isOnline)
  const [justSynced, setJustSynced] = useState(false)

  // Show toast notifications when connection status changes
  useEffect(() => {
    if (previousOnlineState !== isOnline) {
      if (isOnline) {
        toast({
          title: "Bağlantı Kuruldu",
          description: "İnternet bağlantısı yeniden sağlandı. Veriler senkronize ediliyor...",
          duration: 3000,
        })
      } else {
        toast({
          title: "Bağlantı Kesildi",
          description: "Çevrimdışı moddasınız. Yaptığınız işlemler internet bağlantısı geldiğinde senkronize edilecek.",
          variant: "destructive",
          duration: 5000,
        })
      }
      setPreviousOnlineState(isOnline)
    }
  }, [isOnline, previousOnlineState, toast])

  // Show success message when sync completes
  useEffect(() => {
    if (isOnline && !hasPendingWrites && !isSyncing && previousOnlineState) {
      setJustSynced(true)
      toast({
        title: "Senkronizasyon Tamamlandı",
        description: "Tüm veriler başarıyla senkronize edildi.",
        duration: 3000,
      })

      // Hide the "just synced" badge after 5 seconds
      const timer = setTimeout(() => {
        setJustSynced(false)
      }, 5000)

      return () => clearTimeout(timer)
    }
  }, [isOnline, hasPendingWrites, isSyncing, previousOnlineState])

  // Don't show anything if online and showWhenOnline is false (unless just synced)
  if (isOnline && !showWhenOnline && !justSynced) {
    return null
  }

  // Determine indicator style and content
  const getIndicatorProps = () => {
    if (!isOnline) {
      return {
        bgColor: "bg-red-500/90",
        icon: <WifiOff className="w-4 h-4" />,
        text: "Çevrimdışı Mod",
        subtext: "Veriler senkronize edilecek",
        pulse: true
      }
    }

    if (hasPendingWrites || isSyncing) {
      return {
        bgColor: "bg-yellow-500/90",
        icon: <Loader2 className="w-4 h-4 animate-spin" />,
        text: "Senkronize Ediliyor",
        subtext: `${hasPendingWrites ? "Bekleyen işlemler var" : ""}`,
        pulse: false
      }
    }

    if (justSynced) {
      return {
        bgColor: "bg-green-500/90",
        icon: <CheckCircle2 className="w-4 h-4" />,
        text: "Senkronize Edildi",
        subtext: "Tüm veriler kaydedildi",
        pulse: false
      }
    }

    if (showWhenOnline) {
      return {
        bgColor: "bg-green-500/90",
        icon: <Wifi className="w-4 h-4" />,
        text: "Çevrimiçi",
        subtext: "",
        pulse: false
      }
    }

    return null
  }

  const indicatorProps = getIndicatorProps()
  if (!indicatorProps) return null

  const positionClasses = position === "top"
    ? "top-4 left-1/2 -translate-x-1/2"
    : "bottom-4 left-1/2 -translate-x-1/2"

  return (
    <div
      className={`fixed ${positionClasses} z-50 animate-in fade-in slide-in-from-top-2 duration-300`}
    >
      <div
        className={`${indicatorProps.bgColor} text-white px-4 py-2 rounded-full shadow-lg flex items-center gap-2 text-sm font-medium ${
          indicatorProps.pulse ? "animate-pulse" : ""
        }`}
      >
        {indicatorProps.icon}
        <div className="flex flex-col">
          <span className="leading-tight">{indicatorProps.text}</span>
          {indicatorProps.subtext && (
            <span className="text-xs opacity-90 leading-tight">
              {indicatorProps.subtext}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * Compact version for embedding in headers
 */
export function CompactOfflineIndicator() {
  const { isOnline } = useOnlineStatus()
  const { hasPendingWrites, isSyncing } = useSyncStatus()

  if (isOnline && !hasPendingWrites && !isSyncing) {
    return (
      <div className="flex items-center gap-1.5 text-xs text-green-600">
        <Cloud className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Çevrimiçi</span>
      </div>
    )
  }

  if (!isOnline) {
    return (
      <div className="flex items-center gap-1.5 text-xs text-red-600 animate-pulse">
        <CloudOff className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Çevrimdışı</span>
      </div>
    )
  }

  if (hasPendingWrites || isSyncing) {
    return (
      <div className="flex items-center gap-1.5 text-xs text-yellow-600">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        <span className="hidden sm:inline">Senkronize ediliyor...</span>
      </div>
    )
  }

  return null
}
