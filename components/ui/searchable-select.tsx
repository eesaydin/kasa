"use client"

import * as React from "react"
import { Check, ChevronsUpDown } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { compactSearchText, filterAndRankItems, normalizeBarcode } from "@/lib/search"

export interface SearchableSelectOption {
  value: string
  label: string
  searchText?: string // Ek arama metni (örn: barkod)
  keywords?: string[]
  disabled?: boolean
  meta?: Record<string, string | number | null>
}

interface SearchableSelectProps {
  options: SearchableSelectOption[]
  value?: string
  onValueChange: (value: string) => void
  placeholder?: string
  searchPlaceholder?: string
  emptyText?: string
  disabled?: boolean
  className?: string
  businessRankByValue?: Map<string, number>
  exactMatchMetaKey?: string
}

function valueExactlyMatchesSearch(value: unknown, search: string) {
  const valueText = compactSearchText(value)
  const searchText = compactSearchText(search)

  if (!valueText || !searchText) return false
  if (valueText === searchText) return true

  const searchBarcode = normalizeBarcode(search)
  if (!searchBarcode || searchText !== searchBarcode) return false

  return normalizeBarcode(value) === searchBarcode
}

function isLikelyBarcodeSearch(search: string) {
  const searchBarcode = normalizeBarcode(search)
  const searchText = compactSearchText(search)

  return searchBarcode.length >= 8 && searchText === searchBarcode
}

function valueContainsSearch(value: unknown, search: string) {
  const valueText = compactSearchText(value)
  const searchText = compactSearchText(search)

  if (!valueText || !searchText) return false
  if (valueText.includes(searchText)) return true
  if (!isLikelyBarcodeSearch(search)) return false

  return normalizeBarcode(value).includes(normalizeBarcode(search))
}

export function SearchableSelect({
  options,
  value,
  onValueChange,
  placeholder = "Seçin...",
  searchPlaceholder = "Ara...",
  emptyText = "Sonuç bulunamadı.",
  disabled = false,
  className,
  businessRankByValue,
  exactMatchMetaKey,
}: SearchableSelectProps) {
  const [open, setOpen] = React.useState(false)
  const [search, setSearch] = React.useState("")

  const selectedOption = options.find((option) => option.value === value)

  const rankedOptions = React.useMemo(() => {
    if (!search.trim()) return options

    const sortOptions = (items: SearchableSelectOption[]) =>
      [...items].sort((a, b) => {
        const businessDiff =
          (businessRankByValue?.get(b.value) || 0) -
          (businessRankByValue?.get(a.value) || 0)

        return businessDiff || a.label.localeCompare(b.label, "tr")
      })

    if (exactMatchMetaKey) {
      const exactMatches = options.filter((option) =>
        valueExactlyMatchesSearch(option.meta?.[exactMatchMetaKey], search)
      )

      if (exactMatches.length > 0) {
        return sortOptions(exactMatches)
      }

      if (isLikelyBarcodeSearch(search)) {
        return sortOptions(
          options.filter((option) =>
            valueContainsSearch(option.meta?.[exactMatchMetaKey], search)
          )
        )
      }
    }

    return filterAndRankItems(
      options,
      search,
      [
        { key: "label", weight: 10, getValue: (option) => option.label },
        { key: "searchText", weight: 7, getValue: (option) => option.searchText },
        { key: "keywords", weight: 5, getValue: (option) => option.keywords },
        { key: "value", weight: 1, getValue: (option) => option.value },
      ],
      {
        tieBreaker: (a, b) => a.label.localeCompare(b.label, "tr"),
        businessRank: businessRankByValue
          ? (option) => Math.max(0, businessRankByValue.get(option.value) || 0)
          : undefined,
      }
    ).map((result) => result.item)
  }, [options, search, businessRankByValue, exactMatchMetaKey])

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen)
        if (!nextOpen) setSearch("")
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn(
            "w-full justify-between font-normal",
            !value && "text-muted-foreground",
            className
          )}
          disabled={disabled}
        >
          <span className="truncate">
            {selectedOption ? selectedOption.label : placeholder}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder={searchPlaceholder}
            value={search}
            onValueChange={setSearch}
          />
          <CommandList>
            {rankedOptions.length === 0 ? (
              <CommandEmpty>{emptyText}</CommandEmpty>
            ) : (
              <CommandGroup>
                {rankedOptions.map((option) => (
                  <CommandItem
                    key={option.value}
                    value={option.value}
                    disabled={option.disabled}
                    onSelect={() => {
                      if (option.disabled) return
                      onValueChange(option.value)
                      setOpen(false)
                      setSearch("")
                    }}
                  >
                    <Check
                      className={cn(
                        "mr-2 h-4 w-4",
                        value === option.value ? "opacity-100" : "opacity-0"
                      )}
                    />
                    <span className="truncate">{option.label}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
