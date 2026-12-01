"use client"

import { useRouter } from "next/navigation"
import { LineChart, Line, ResponsiveContainer, XAxis, Tooltip } from "recharts"
import { Loader2, Sun, Cloud, CloudRain, CloudSnow, CloudLightning, CloudDrizzle, CloudFog, CloudSun } from "lucide-react"
import { useAuth } from "@/contexts/auth-context"
import { useAppHeader } from "@/contexts/app-header-context"
import { useDashboardStats } from "@/hooks/use-dashboard-stats"
import { formatCurrency, formatPercentage } from "@/lib/utils/number-format"
import { useState, useEffect } from "react"

const getWeatherIcon = (code: number) => {
  if (code === 0) return <Sun className="w-4 h-4 text-amber-500" />
  if (code === 1 || code === 2) return <CloudSun className="w-4 h-4 text-zinc-500" />
  if (code === 3) return <Cloud className="w-4 h-4 text-zinc-500" />
  if (code === 45 || code === 48) return <CloudFog className="w-4 h-4 text-zinc-400" />
  if (code >= 51 && code <= 55) return <CloudDrizzle className="w-4 h-4 text-blue-400" />
  if (code >= 61 && code <= 65) return <CloudRain className="w-4 h-4 text-blue-500" />
  if (code >= 71 && code <= 77) return <CloudSnow className="w-4 h-4 text-sky-300" />
  if (code >= 95) return <CloudLightning className="w-4 h-4 text-purple-500" />
  return <Cloud className="w-4 h-4 text-zinc-500" />
}

type MiniChartSeries = {
  dataKey: string
  label: string
  color: string
}

function formatMiniChartValue(value: number, isCurrency: boolean) {
  if (isCurrency) {
    return formatCurrency(value, { minimumFractionDigits: 0, maximumFractionDigits: 0 })
  }

  return value.toLocaleString("tr-TR", { maximumFractionDigits: 0 })
}

const channelChartSeries = {
  sales: [
    { dataKey: "storeSales", label: "Mağaza", color: "#0066FF" },
    { dataKey: "onlineSales", label: "Online", color: "#f97316" },
  ],
  transactions: [
    { dataKey: "storeTransactions", label: "Mağaza", color: "#0066FF" },
    { dataKey: "onlineTransactions", label: "Online", color: "#f97316" },
  ],
  averageBasket: [
    { dataKey: "storeAverageBasket", label: "Mağaza", color: "#0066FF" },
    { dataKey: "onlineAverageBasket", label: "Online", color: "#f97316" },
  ],
  cost: [
    { dataKey: "storeCost", label: "Mağaza", color: "#0066FF" },
    { dataKey: "onlineCost", label: "Online", color: "#f97316" },
  ],
} satisfies Record<string, MiniChartSeries[]>

function DashboardHeaderStatus({ userName }: { userName: string }) {
  const [time, setTime] = useState<Date | null>(null)
  const [weather, setWeather] = useState<{ temp: number; code: number } | null>(null)

  useEffect(() => {
    setTime(new Date())
    const timer = setInterval(() => setTime(new Date()), 1000)

    // Open-Meteo free API for Istanbul
    fetch('https://api.open-meteo.com/v1/forecast?latitude=41.0138&longitude=28.9497&current=temperature_2m,weather_code')
      .then(res => res.json())
      .then(data => {
         if (data && data.current) {
            setWeather({ temp: data.current.temperature_2m, code: data.current.weather_code })
         }
      })
      .catch(console.error)

    return () => clearInterval(timer)
  }, [])

  const currentHour = time?.getHours() ?? 12
  let greeting = "İyi Geceler"
  if (currentHour >= 6 && currentHour < 12) greeting = "Günaydın"
  else if (currentHour >= 12 && currentHour < 18) greeting = "İyi Günler"
  else if (currentHour >= 18 && currentHour < 24) greeting = "İyi Akşamlar"

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2">
      <div className="flex items-center gap-2">
         <span className="text-[15px] text-zinc-500 font-medium">{greeting}</span>
         <span className="text-[15px] font-semibold text-zinc-900">{userName}</span>
      </div>

      <div className="flex items-center gap-4 text-[13px] font-medium text-zinc-500 bg-white/50 px-3 py-1.5 rounded-full border border-zinc-200/50 shadow-sm">
        {time && (
          <span className="tracking-wide">
            {time.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}
          </span>
        )}

        <div className="flex items-center gap-1.5">
          {weather ? (
             <>
               {getWeatherIcon(weather.code)}
               <span>{Math.round(weather.temp)}° İstanbul</span>
             </>
          ) : (
             <span className="animate-pulse">Hava durumu...</span>
          )}
        </div>
      </div>
    </div>
  )
}

export default function Dashboard() {
  const { userProfile } = useAuth()
  const router = useRouter()
  const { setHeaderButtons } = useAppHeader()

  const {
    todayStats,
    monthlyStats,
    last30DaysSales,
    loading: statsLoading,
    error: statsError
  } = useDashboardStats()

  const monthlyNetProfit = monthlyStats?.netProfit || 0
  const monthlyProfitMargin = monthlyStats?.profitMargin || 0
  const monthlyTotalOutflow =
    (monthlyStats?.totalCost || 0) +
    (monthlyStats?.totalExpenses || 0) +
    (monthlyStats?.totalRefunds || 0) -
    (monthlyStats?.totalRefundCost || 0)
  const isAdmin = userProfile?.role === "admin"

  const rawName = userProfile?.name || userProfile?.email?.split('@')[0] || "Kullanıcı"
  const userName = rawName.charAt(0).toUpperCase() + rawName.slice(1)

  useEffect(() => {
    setHeaderButtons([])
    return () => setHeaderButtons([])
  }, [setHeaderButtons])

  const todayProfitMargin = todayStats?.profitMargin || 0

  // Sub-charts logic
  const MiniChart = ({
    data,
    dataKey,
    isCurrency = true,
    series,
    summaryKey,
    summaryLabel = "Toplam",
  }: {
    data: any[]
    dataKey?: string
    isCurrency?: boolean
    series?: MiniChartSeries[]
    summaryKey?: string
    summaryLabel?: string
  }) => {
    const chartSeries = series || (dataKey ? [{ dataKey, label: "", color: "#0066FF" }] : [])
    const ticks = data && data.length > 0 
      ? data.filter((_, i) => i % Math.ceil(data.length / 6) === 0).map(d => d.date) 
      : [];

    return (
     <div className="absolute bottom-2 left-6 right-6 h-[80px] z-20">
        <ResponsiveContainer width="100%" height="100%">
           <LineChart data={data} margin={{ top: 5, right: 0, left: 0, bottom: 0 }}>
              <Tooltip 
                cursor={{ stroke: '#e4e4e7', strokeWidth: 1, strokeDasharray: '4 4' }}
                isAnimationActive={false}
                allowEscapeViewBox={{ x: false, y: false }}
                wrapperStyle={{ pointerEvents: "none", zIndex: 40, maxWidth: "calc(100vw - 2rem)" }}
                content={({ active, payload, label }) => {
                  if (active && payload && payload.length) {
                    const dateStr = payload[0].payload.date;
                    const formattedDate = dateStr ? new Date(dateStr).toLocaleDateString('tr-TR', { month: 'short', day: 'numeric' }) : label;
                    const values = payload.map((item) => ({
                      key: item.dataKey?.toString(),
                      name: item.name,
                      value: typeof item.value === "number" ? item.value : Number(item.value || 0),
                    }))
                    const summaryValue =
                      summaryKey && payload[0].payload
                        ? Number(payload[0].payload[summaryKey] || 0)
                        : values.reduce((sum, item) => sum + item.value, 0)

                    return (
                      <div className="pointer-events-none w-[min(220px,calc(100vw-2rem))] bg-white border border-zinc-200 shadow-md rounded-lg px-3 py-2 text-sm">
                        <p className="text-zinc-500 text-[11px] mb-1">{formattedDate}</p>
                        <div className="flex items-baseline justify-between gap-4">
                          <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">{summaryLabel}</span>
                          <span className="text-[15px] font-semibold tabular-nums text-zinc-950">
                            {formatMiniChartValue(summaryValue, isCurrency)}
                          </span>
                        </div>
                        <div className="mt-1.5 border-t border-zinc-100 pt-1.5 space-y-1">
                          {values.map((item) => {
                            return (
                              <div key={item.key} className="flex items-center justify-between gap-4 text-[12px]">
                                {item.name && <span className="text-zinc-500">{item.name}</span>}
                                <span className="font-medium tabular-nums text-zinc-800">
                                  {formatMiniChartValue(item.value, isCurrency)}
                                </span>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )
                  }
                  return null;
                }}
              />
              <XAxis 
                dataKey="date" 
                axisLine={false} 
                tickLine={false} 
                tick={{ fontSize: 11, fill: '#a1a1aa' }} 
                ticks={ticks}
                tickFormatter={(val) => {
                  if(!val) return '';
                  const d = new Date(val);
                  return isNaN(d.getTime()) ? val : d.toLocaleDateString('tr-TR', { month: 'short', day: 'numeric' });
                }}
                dy={10}
              />
              {chartSeries.map((item) => (
                <Line
                  key={item.dataKey}
                  type="monotone"
                  dataKey={item.dataKey}
                  name={item.label}
                  stroke={item.color}
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4, fill: item.color, stroke: '#fff', strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              ))}
           </LineChart>
        </ResponsiveContainer>
     </div>
    )
  }

  return (
    <>
      <div className="min-h-screen bg-[#F9FAFB] text-zinc-900 p-4 sm:p-6 lg:p-8 font-sans">
        <div className="max-w-[1200px] mx-auto w-full space-y-6">
        {statsError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {statsError.message}
          </div>
        )}
        
        {/* Header - Greeting & Time/Weather */}
        <DashboardHeaderStatus userName={userName} />

        {/* Top Unified Panel */}
        <div className="bg-white border border-zinc-200 rounded-lg overflow-visible shadow-sm">
          
          {/* Row 1: 2 Columns */}
          <div className="grid grid-cols-1 lg:grid-cols-2 border-b border-zinc-200">
            
            {/* Bugünkü Ciro */}
            <div className="group p-8 border-b lg:border-b-0 lg:border-r border-zinc-200 hover:bg-zinc-50/50 transition-colors relative pb-28 min-h-[220px]" onClick={() => router.push("/reports?type=daily-cash")}>
              <h3 className="text-[15px] font-medium text-zinc-900 mb-4 cursor-pointer">Bugünkü Ciro</h3>
              <div className="mb-6 flex items-baseline gap-3 flex-wrap">
                {statsLoading ? (
                  <div className="h-[48px] flex items-center"><Loader2 className="w-5 h-5 animate-spin text-zinc-400" /></div>
                ) : (
                  <>
                    <span className="text-[44px] font-light tracking-tight leading-none text-zinc-900">
                      {formatCurrency(todayStats?.sales.total || 0, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                    </span>
                    <span className="group/margin relative inline-flex items-baseline">
                      <span className="absolute left-0 bottom-full mb-0 whitespace-nowrap text-[12px] font-medium uppercase tracking-wide text-zinc-400 opacity-0 transition-opacity group-hover:opacity-100 group-hover/margin:opacity-100">
                        Kar Marjı
                      </span>
                      <span className={`text-[16px] font-semibold ${!isAdmin ? 'text-zinc-400' : todayProfitMargin >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                        {!isAdmin ? '***' : formatPercentage(todayProfitMargin)}
                      </span>
                    </span>
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[13px] text-zinc-500 relative z-10">
                <div className="w-2.5 h-2.5 rounded-full border-2 border-blue-600 bg-white"></div>
                <span>Bugün (Mağaza: {formatCurrency((todayStats?.sales.total || 0) - (todayStats?.sales.internet || 0), { minimumFractionDigits: 0, maximumFractionDigits: 0 })} / Online: {formatCurrency(todayStats?.sales.internet || 0, { minimumFractionDigits: 0, maximumFractionDigits: 0 })})</span>
              </div>
              {last30DaysSales && last30DaysSales.length > 0 && (
                <MiniChart data={last30DaysSales} series={channelChartSeries.sales} isCurrency={true} summaryKey="sales" />
              )}
            </div>

            {/* Bu Ay Net Kar */}
            <div className="group p-8 hover:bg-zinc-50/50 transition-colors relative pb-28 min-h-[220px]" onClick={() => isAdmin ? router.push("/reports?type=income-expense") : undefined}>
              <h3 className="text-[15px] font-medium text-zinc-900 mb-4 cursor-pointer">Bu Ay Net Kar</h3>
              <div className="mb-6 flex items-baseline gap-3 flex-wrap">
                {statsLoading ? (
                  <div className="h-[48px] flex items-center"><Loader2 className="w-5 h-5 animate-spin text-zinc-400" /></div>
                ) : (
                  <>
                    <span className={`text-[44px] font-light tracking-tight leading-none ${!isAdmin ? 'text-zinc-400' : monthlyNetProfit >= 0 ? 'text-zinc-900' : 'text-red-600'}`}>
                      {!isAdmin ? '***' : formatCurrency(monthlyNetProfit, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                    </span>
                    <span className="group/margin relative inline-flex items-baseline">
                      <span className="absolute left-0 bottom-full mb-0 whitespace-nowrap text-[12px] font-medium uppercase tracking-wide text-zinc-400 opacity-0 transition-opacity group-hover:opacity-100 group-hover/margin:opacity-100">
                        Kar Marjı
                      </span>
                      <span className={`text-[16px] font-semibold ${!isAdmin ? 'text-zinc-400' : monthlyProfitMargin >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                        {!isAdmin ? '***' : formatPercentage(monthlyProfitMargin)}
                      </span>
                    </span>
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[13px] text-zinc-500 relative z-10">
                <div className="w-2.5 h-2.5 rounded-full border-2 border-blue-600 bg-white"></div>
                <span>{!isAdmin ? 'Bu Ay' : `Bu Ay (Gelir: ${formatCurrency(monthlyStats?.totalRevenue || 0, { minimumFractionDigits: 0, maximumFractionDigits: 0 })})`}</span>
                {isAdmin && (
                  <>
                    <div className="w-2.5 h-2.5 rounded-full border-2 border-red-500 bg-white ml-2"></div>
                    <span>Gider: {formatCurrency(monthlyTotalOutflow, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</span>
                  </>
                )}
              </div>
              {monthlyStats?.chartData && monthlyStats.chartData.length > 0 && (
                <MiniChart
                  data={monthlyStats.chartData}
                  isCurrency={true}
                  summaryKey="profit"
                  summaryLabel="Net"
                  series={[
                    { dataKey: "revenue", label: "Gelir", color: "#0066FF" },
                    { dataKey: "expenses", label: "Gider", color: "#ef4444" },
                  ]}
                />
              )}
            </div>

          </div>

          {/* Row 2: 3 Columns - Chartable Metrics */}
          <div className="grid grid-cols-1 lg:grid-cols-3 border-b border-zinc-200">
            {/* Günlük İşlem Hacmi */}
            <div className="p-8 border-b lg:border-b-0 lg:border-r border-zinc-200 hover:bg-zinc-50/50 transition-colors relative pb-28 min-h-[200px]">
              <h3 className="text-[15px] font-medium text-zinc-900 mb-4">Günlük İşlem Hacmi</h3>
              <div className="mb-6">
                {statsLoading ? (
                  <div className="h-[48px] flex items-center"><Loader2 className="w-5 h-5 animate-spin text-zinc-400" /></div>
                ) : (
                  <span className="text-4xl font-light tracking-tight leading-none text-zinc-900">
                    {todayStats?.transactionCount || 0}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-[13px] text-zinc-500 relative z-10">
                <div className="w-2.5 h-2.5 rounded-full border-2 border-blue-600 bg-white"></div>
                <span>bugünkü toplam işlem (fiş) sayısı</span>
              </div>
              {last30DaysSales && last30DaysSales.length > 0 && (
                <MiniChart data={last30DaysSales} series={channelChartSeries.transactions} isCurrency={false} summaryKey="transactions" />
              )}
            </div>

            {/* Ortalama Sepet Tutarı */}
            <div className="p-8 border-b lg:border-b-0 lg:border-r border-zinc-200 hover:bg-zinc-50/50 transition-colors relative pb-28 min-h-[200px]">
              <h3 className="text-[15px] font-medium text-zinc-900 mb-4">Ortalama Sepet</h3>
              <div className="mb-6">
                {statsLoading ? (
                  <div className="h-[48px] flex items-center"><Loader2 className="w-5 h-5 animate-spin text-zinc-400" /></div>
                ) : (
                  <span className="text-4xl font-light tracking-tight leading-none text-zinc-900">
                    {formatCurrency(todayStats?.averageBasket || 0, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-[13px] text-zinc-500 relative z-10">
                <div className="w-2.5 h-2.5 rounded-full border-2 border-blue-600 bg-white"></div>
                <span>bugünkü sepet ortalaması</span>
              </div>
              {last30DaysSales && last30DaysSales.length > 0 && (
                <MiniChart data={last30DaysSales} series={channelChartSeries.averageBasket} isCurrency={true} summaryKey="averageBasket" summaryLabel="Ortalama" />
              )}
            </div>

            {/* Maliyet Trendi */}
            <div className="p-8 hover:bg-zinc-50/50 transition-colors relative pb-28 min-h-[200px]" onClick={() => isAdmin ? router.push("/reports?type=income-expense") : undefined}>
              <h3 className="text-[15px] font-medium text-zinc-900 mb-4 cursor-pointer">Maliyet Trendi</h3>
              <div className="mb-6">
                {statsLoading ? (
                  <div className="h-[48px] flex items-center"><Loader2 className="w-5 h-5 animate-spin text-zinc-400" /></div>
                ) : (
                  <span className={`text-4xl font-light tracking-tight leading-none ${!isAdmin ? 'text-zinc-400' : 'text-zinc-900'}`}>
                    {!isAdmin ? '***' : formatCurrency(todayStats?.totalCost || 0, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-[13px] text-zinc-500 relative z-10">
                <div className="w-2.5 h-2.5 rounded-full border-2 border-blue-600 bg-white"></div>
                <span>{!isAdmin ? '***' : 'bugünkü satılan ürün maliyeti'}</span>
              </div>
              {last30DaysSales && last30DaysSales.length > 0 && (
                <MiniChart data={last30DaysSales} series={channelChartSeries.cost} isCurrency={true} summaryKey="cost" />
              )}
            </div>
          </div>

        </div>

        </div>
      </div>
    </>
  )
}
