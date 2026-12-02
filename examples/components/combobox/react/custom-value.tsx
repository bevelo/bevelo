// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
"use client"

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemIndicator,
  ComboboxLabel,
  ComboboxList,
} from "@bevelo/react/combobox"
import { CheckIcon } from "lucide-react"
import { useLog } from "../../../shared/react/log"
import * as React from "react"

const titles = [
  "Designer",
  "Engineer",
  "Engineering manager",
  "Product manager",
  "Researcher",
]

function Example() {
  const log = useLog()
  const [value, setValue] = React.useState<string | null>(null)

  return (
    <Combobox
      allowCustomValue
      value={value}
      onChange={(next) => {
        const val = typeof next === "string" ? next : null
        setValue(val)
        log(`${val ? `“${val}”` : "No title"}`)
      }}
    >
      <div data-slot="stack">
        <ComboboxLabel>Job title</ComboboxLabel>
        <ComboboxInput placeholder="Type any title…" />
      </div>
      <ComboboxContent>
        <ComboboxEmpty>
          {(state) =>
            state.empty ? `Press Enter to use “${state.query}”.` : null
          }
        </ComboboxEmpty>
        <ComboboxList>
          {titles.map((title) => (
            <ComboboxItem key={title} value={title}>
              {title}
              <ComboboxItemIndicator>
                <CheckIcon aria-hidden="true" />
              </ComboboxItemIndicator>
            </ComboboxItem>
          ))}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}

export { Example }
