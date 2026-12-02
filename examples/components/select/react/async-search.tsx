// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
"use client"

import { useAsyncOptions } from "@bevelo/react/async-options"
import { Field, FieldLabel } from "@bevelo/react/field"
import { Select, SelectContent, SelectEmpty, SelectItem, SelectItemIndicator, SelectList, SelectTrigger, SelectValue } from "@bevelo/react/select";
import { SelectInputPart, SelectStatusPart } from "@bevelo/react/select/parts";
import { CheckIcon, ChevronDownIcon } from "lucide-react"

const countryList = [
  { value: "ar", label: "Argentina" },
  { value: "au", label: "Australia" },
  { value: "at", label: "Austria" },
  { value: "be", label: "Belgium" },
  { value: "br", label: "Brazil" },
  { value: "ca", label: "Canada" },
  { value: "cl", label: "Chile" },
  { value: "cn", label: "China" },
  { value: "dk", label: "Denmark" },
  { value: "fi", label: "Finland" },
  { value: "fr", label: "France" },
  { value: "de", label: "Germany" },
  { value: "gr", label: "Greece" },
  { value: "in", label: "India" },
  { value: "ie", label: "Ireland" },
  { value: "it", label: "Italy" },
  { value: "jp", label: "Japan" },
  { value: "mx", label: "Mexico" },
  { value: "nl", label: "Netherlands" },
  { value: "no", label: "Norway" },
  { value: "pt", label: "Portugal" },
  { value: "es", label: "Spain" },
  { value: "se", label: "Sweden" },
  { value: "ch", label: "Switzerland" },
]

function searchCountries(
  query: string,
  { signal, page }: { signal: AbortSignal; page: number }
) {
  return new Promise<{ items: typeof countryList; hasMore: boolean }>(
    (resolve, reject) => {
      const timer = setTimeout(() => {
        const needle = query.trim().toLowerCase()
        const found = countryList.filter((country) =>
          country.label.toLowerCase().includes(needle)
        )
        resolve({
          items: found.slice(page * 6, page * 6 + 6),
          hasMore: found.length > page * 6 + 6,
        })
      }, 400)
      signal.addEventListener("abort", () => {
        clearTimeout(timer)
        reject(signal.reason)
      })
    }
  )
}

function Example() {
  const results = useAsyncOptions(searchCountries, { immediate: true })

  return (
    <Field>
      <FieldLabel>Country</FieldLabel>
      <Select
        options={results.items}
        status={results.status}
        onQueryChange={results.setQuery}
        placeholder="Select a country"
      >
        <SelectTrigger>
          <SelectValue />
          <ChevronDownIcon />
        </SelectTrigger>
        <SelectContent>
          <SelectInputPart
            aria-label="Search countries"
            placeholder="Search countries…"
          />
          <SelectEmpty>
            {(state) =>
              state.empty && !state.loading
                ? `No countries match “${state.query}”.`
                : null
            }
          </SelectEmpty>
          <SelectList>
            {(state) =>
              (
                state.items as {
                  value: string
                  label: string
                  disabled?: boolean
                }[]
              ).map((item) => (
                <SelectItem
                  key={item.value}
                  value={item.value}
                  label={item.label}
                  disabled={item.disabled}
                >
                  {item.label}
                  <SelectItemIndicator>
                    <CheckIcon />
                  </SelectItemIndicator>
                </SelectItem>
              ))
            }
          </SelectList>
          <SelectStatusPart>
            {(state) =>
              state.loading
                ? "Loading…"
                : state.status === "error"
                  ? "Couldn't load countries."
                  : `${state.count} shown`
            }
          </SelectStatusPart>
        </SelectContent>
      </Select>
    </Field>
  )
}

export { Example }
