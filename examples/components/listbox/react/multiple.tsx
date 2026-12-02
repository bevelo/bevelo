// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
"use client"

import {
  Listbox,
  ListboxItem,
  ListboxItemIndicator,
} from "@bevelo/react/listbox"
import { CheckIcon } from "lucide-react"
import { useLog } from "../../../shared/react/log"

const toppings = [
  { value: "basil", label: "Basil" },
  { value: "cheese", label: "Extra cheese" },
  { value: "mushroom", label: "Mushroom" },
  { value: "olive", label: "Olive" },
  { value: "onion", label: "Onion" },
  { value: "pepper", label: "Pepper" },
]

function Example() {
  const log = useLog()

  return (
    <Listbox
      multiple
      defaultValue={["cheese", "onion"]}
      onChange={(value) =>
        log(`${Array.isArray(value) ? value.join(", ") || "Nothing" : value || "Nothing"}`)
      }
      aria-label="Toppings"
    >
      {toppings.map((topping) => (
        <ListboxItem key={topping.value} value={topping.value}>
          {topping.label}
          <ListboxItemIndicator>
            <CheckIcon aria-hidden="true" />
          </ListboxItemIndicator>
        </ListboxItem>
      ))}
    </Listbox>
  )
}

export { Example }
