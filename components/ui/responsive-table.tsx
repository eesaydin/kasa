/**
 * Responsive Table Component
 *
 * Desktop: Shows as table
 * Mobile: Shows as cards
 *
 * Usage:
 * <ResponsiveTable
 *   columns={[
 *     { key: "name", label: "Name" },
 *     { key: "email", label: "Email" }
 *   ]}
 *   data={users}
 *   renderActions={(item) => <Button>Edit</Button>}
 * />
 */

import { ReactNode } from "react"
import { Card } from "./card"

interface Column<T> {
  key: keyof T | string
  label: string
  render?: (item: T) => ReactNode
  className?: string
  hideOnMobile?: boolean
}

interface ResponsiveTableProps<T> {
  columns: Column<T>[]
  data: T[]
  renderActions?: (item: T) => ReactNode
  emptyMessage?: string
  itemKey: (item: T) => string
  footer?: T
}

export function ResponsiveTable<T extends Record<string, any>>({
  columns,
  data,
  renderActions,
  emptyMessage = "Veri bulunamadı",
  itemKey,
  footer,
}: ResponsiveTableProps<T>) {
  if (data.length === 0) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        {emptyMessage}
      </div>
    )
  }

  return (
    <>
      {/* Desktop Table View */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-border">
              {columns.map((col, idx) => (
                <th
                  key={idx}
                  className={`text-left p-3 text-sm font-semibold text-foreground ${col.className || ""}`}
                >
                  {col.label}
                </th>
              ))}
              {renderActions && (
                <th className="text-right p-3 text-sm font-semibold text-foreground">
                  İşlemler
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {data.map((item) => (
              <tr
                key={itemKey(item)}
                className="border-b border-border hover:bg-muted/50 transition-colors"
              >
                {columns.map((col, idx) => (
                  <td key={idx} className={`p-3 text-sm ${col.className || ""}`}>
                    {col.render ? col.render(item) : String(item[col.key] ?? "-")}
                  </td>
                ))}
                {renderActions && (
                  <td className="p-3 text-right">{renderActions(item)}</td>
                )}
              </tr>
            ))}
          </tbody>
          {footer && (
            <tfoot className="bg-muted/50 font-bold">
              <tr className="border-t border-border">
                {columns.map((col, idx) => (
                  <td key={idx} className={`p-3 text-sm ${col.className || ""}`}>
                    {col.render ? col.render(footer) : String(footer[col.key] ?? "-")}
                  </td>
                ))}
                {renderActions && <td className="p-3"></td>}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Mobile Card View */}
      <div className="md:hidden space-y-3">
        {data.map((item) => (
          <Card
            key={itemKey(item)}
            className="p-4 bg-card border border-border"
          >
            <div className="space-y-2">
              {columns
                .filter((col) => !col.hideOnMobile)
                .map((col, idx) => (
                  <div key={idx} className="flex justify-between items-start gap-2">
                    <span className="text-sm font-medium text-muted-foreground min-w-[100px]">
                      {col.label}:
                    </span>
                    <span className="text-sm text-foreground text-right flex-1">
                      {col.render ? col.render(item) : String(item[col.key] ?? "-")}
                    </span>
                  </div>
                ))}
              {renderActions && (
                <div className="pt-3 border-t border-border mt-3 flex gap-2 justify-end">
                  {renderActions(item)}
                </div>
              )}
            </div>
          </Card>
        ))}
        {footer && (
          <Card className="p-4 bg-muted/50 border border-border mt-4">
            <div className="space-y-2 font-bold">
              <div className="text-center pb-2 border-b border-border/50 mb-2">ÖZET / TOPLAM</div>
              {columns
                .filter((col) => !col.hideOnMobile)
                .map((col, idx) => (
                  <div key={idx} className="flex justify-between items-start gap-2">
                    <span className="text-sm font-bold text-muted-foreground min-w-[100px]">
                      {col.label}:
                    </span>
                    <span className="text-sm text-foreground text-right flex-1">
                      {col.render ? col.render(footer) : String(footer[col.key] ?? "-")}
                    </span>
                  </div>
                ))}
            </div>
          </Card>
        )}
      </div>
    </>
  )
}
