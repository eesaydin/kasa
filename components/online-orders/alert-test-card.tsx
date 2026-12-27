"use client"

import { useEffect, useState } from "react"
import { Volume2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { cancelAlertTest, pendingAlertTest, scheduleAlertTest } from "@/lib/online-orders/alert-test"

const DELAYS = [2, 10]
const timeOf = (at: number) => new Date(at).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })

/** Sipariş sesinin sekme arkadayken de çalıp çalmadığını denetir */
export function AlertTestCard() {
  const [due, setDue] = useState<number | null>(null)

  useEffect(() => {
    const refresh = () => setDue(pendingAlertTest())
    refresh()
    const timer = window.setInterval(refresh, 1000)
    return () => window.clearInterval(timer)
  }, [])

  return (
    <Card className="p-6">
      <div className="flex items-start gap-3">
        <Volume2 className="mt-1 h-6 w-6 flex-shrink-0 text-primary" />
        <div className="flex-1">
          <h3 className="mb-1 text-xl font-semibold">Sipariş sesini dene</h3>
          <p className="text-sm text-muted-foreground">
            Süreyi seçip başka bir sekmeye geçin. Süre dolduktan sonra en geç bir dakika içinde ses çalmalı. Gerçek sipariş oluşmaz.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {due ? (
              <>
                <span className="mr-1 text-sm font-medium">{timeOf(due)} için kuruldu</span>
                <Button
                  variant="outline"
                  onClick={() => {
                    cancelAlertTest()
                    setDue(null)
                  }}
                >
                  Vazgeç
                </Button>
              </>
            ) : (
              DELAYS.map((minutes) => (
                <Button
                  key={minutes}
                  variant="outline"
                  onClick={() => {
                    scheduleAlertTest(minutes * 60_000)
                    setDue(pendingAlertTest())
                  }}
                >
                  {minutes} dakika sonra
                </Button>
              ))
            )}
          </div>
        </div>
      </div>
    </Card>
  )
}
