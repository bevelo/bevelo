"use client"

import {
  Listbox,
  ListboxItem,
  ListboxItemIndicator,
  type ListData,
} from "@bevelo/react/listbox"
import { CheckIcon } from "lucide-react"
import { useLog } from "../../../shared/react/log"

const plans = [
  { value: "hobby", label: "Hobby", price: 0 },
  { value: "pro", label: "Pro", price: 20 },
  { value: "team", label: "Team", price: 50 },
  {
    value: "enterprise",
    label: "Enterprise",
    price: 200,
    disabled: true,
  },
] satisfies ListData

const plansById = new Map(plans.map((plan) => [plan.value, plan]))

function Example() {
  const log = useLog()

  return (
    <Listbox
      items={plans}
      defaultValue={plans[1]?.value ?? ""}
      onValueChange={(selected) => {
        const plan = typeof selected === "string" ? plansById.get(selected) : undefined
        log(plan ? `${plan.value}, $${String(plan.price)} a month` : "No plan")
      }}
      aria-label="Plan"
    >
      {plans.map((plan) => (
        <ListboxItem
          key={plan.value}
          value={plan.value}
          disabled={plan.disabled}
        >
          {plan.label}
          <ListboxItemIndicator>
            <CheckIcon aria-hidden="true" />
          </ListboxItemIndicator>
        </ListboxItem>
      ))}
    </Listbox>
  )
}

export { Example }
