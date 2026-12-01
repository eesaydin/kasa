"use client"

import { useState, useMemo, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Plus, Search, ChevronRight, Loader2, Download, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useCustomersContext } from "@/contexts/customers-context"
import { useAppHeader } from "@/contexts/app-header-context"
import { AddCustomerModal } from "@/components/add-customer-modal"
import { searchCustomers } from "@/lib/search"

export default function CustomersPage() {
  const router = useRouter()
  const { customers, loading } = useCustomersContext()
  const { setHeaderButtons } = useAppHeader()
  
  const [searchQuery, setSearchQuery] = useState("")
  const [activeTab, setActiveTab] = useState("all")
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false)

  // Configure app header buttons
  useEffect(() => {
    setHeaderButtons([
      <Button
        key="export-customers"
        variant="outline"
        onClick={() => {
          // Future CSV export logic here
        }}
        className="hidden md:flex gap-2"
      >
        <Download className="w-4 h-4" />
        Dışa Aktar
      </Button>,
      <Button
        key="add-customer"
        onClick={() => setIsAddDialogOpen(true)}
        className="bg-primary text-primary-foreground gap-2"
      >
        <Plus className="w-4 h-4" />
        <span className="hidden md:inline">Yeni Müşteri</span>
      </Button>
    ])

    return () => setHeaderButtons([])
  }, [setHeaderButtons])

  // Filter and sort customers
  const filteredCustomers = useMemo(() => {
    let filtered = searchCustomers(customers, searchQuery)

    if (activeTab === "debt") {
      filtered = filtered.filter(c => c.totalBalance > 0)
    } else if (activeTab === "nodebt") {
      filtered = filtered.filter(c => c.totalBalance <= 0)
    }

    return filtered
  }, [customers, searchQuery, activeTab])

  // Tab counts
  const allCount = customers.length
  const debtCount = customers.filter(c => c.totalBalance > 0).length
  const noDebtCount = customers.filter(c => c.totalBalance <= 0).length

  const tabs: { key: string; label: string; count: number }[] = [
    { key: "all", label: "Tümü", count: allCount },
    { key: "debt", label: "Borçlular", count: debtCount },
    { key: "nodebt", label: "Temiz", count: noDebtCount },
  ]

  return (
    <div className="min-h-screen bg-[#F9FAFB] text-zinc-900 font-sans">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        
        <AddCustomerModal
          open={isAddDialogOpen}
          onOpenChange={setIsAddDialogOpen}
        />

        {/* Page Header */}
        <div className="mb-6">
          <h1 className="text-[28px] sm:text-[32px] font-semibold text-zinc-900 tracking-tight leading-tight">
            Müşteri Yönetimi
          </h1>
        </div>

        {/* Status Tabs */}
        <div className="flex items-center gap-0 border-b border-zinc-200 mb-0 overflow-x-auto">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`relative flex items-center gap-2 px-4 py-3 text-[13px] font-medium whitespace-nowrap transition-colors
                ${activeTab === tab.key ? "text-zinc-900" : "text-zinc-500 hover:text-zinc-700"}`}
            >
              {tab.key === "all" && (
                <span className={`flex items-center justify-center min-w-[28px] h-[22px] px-1.5 text-[12px] font-semibold rounded-md
                  ${activeTab === "all" ? "bg-blue-600 text-white" : "bg-zinc-100 text-zinc-600"}`}>
                  {tab.count}
                </span>
              )}
              {tab.label}
              {tab.key !== "all" && (
                <span className={`text-[12px] font-semibold ${activeTab === tab.key ? "text-zinc-900" : "text-zinc-400"}`}>
                  {tab.count}
                </span>
              )}
              {activeTab === tab.key && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-blue-600 rounded-full" />
              )}
            </button>
          ))}
        </div>

        {/* Table Container */}
        <div className="bg-white border border-zinc-200 border-t-0 rounded-b-xl overflow-hidden shadow-sm">
          {/* Filters Row */}
          <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-zinc-100">
            {/* Search */}
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Müşteri Ara..."
                className="h-8 pl-8 pr-3 w-[220px] text-[13px] bg-white border border-zinc-200 rounded-lg text-zinc-700 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all"
              />
            </div>

            {/* Spacer */}
            <div className="flex-1" />

            {/* Clear Filters */}
            {searchQuery && (
              <button
                onClick={() => {
                  setSearchQuery("")
                }}
                className="h-8 px-2.5 text-[13px] text-zinc-500 hover:text-zinc-700 bg-zinc-50 hover:bg-zinc-100 border border-zinc-200 rounded-lg transition-colors flex items-center gap-1.5"
              >
                <X className="w-3 h-3" />
                Temizle
              </button>
            )}
          </div>


          {/* Table */}
          <div className="overflow-x-auto">
            {loading ? (
              <div className="flex justify-center py-20">
                <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
              </div>
            ) : filteredCustomers.length === 0 ? (
              <div className="text-center py-20">
                <p className="text-[14px] text-zinc-500">Müşteri bulunamadı</p>
              </div>
            ) : (
              <table className="w-full">
                <thead>
                  <tr className="border-b border-zinc-100">
                    <th className="text-left px-6 py-3 text-[12px] font-medium text-zinc-500 uppercase tracking-wider">Müşteri Adı</th>
                    <th className="text-left px-4 py-3 text-[12px] font-medium text-zinc-500 uppercase tracking-wider hidden sm:table-cell">Telefon</th>
                    <th className="text-right px-4 py-3 text-[12px] font-medium text-zinc-500 uppercase tracking-wider">Güncel Bakiye</th>
                    <th className="w-[40px] px-4 py-3"></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCustomers.map((customer) => (
                    <tr
                      key={customer.id}
                      onClick={() => router.push(`/customers/${customer.id}`)}
                      className="border-b border-zinc-50 transition-colors cursor-pointer group bg-white hover:bg-zinc-50/80"
                    >
                      <td className="px-6 py-3.5">
                        <span className="text-[14px] font-medium text-zinc-900">
                          {customer.name}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 hidden sm:table-cell">
                        <span className="text-[13px] text-zinc-500">
                          {customer.phone || "—"}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <span
                          className={`text-[14px] font-semibold tabular-nums ${
                            customer.totalBalance > 0
                              ? "text-red-600"
                              : "text-emerald-600"
                          }`}
                        >
                          ₺{customer.totalBalance.toFixed(2)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <ChevronRight className="w-4 h-4 text-zinc-300 group-hover:text-zinc-500 transition-colors" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

      </div>
    </div>
  )
}
