// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
"use client"

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemIcon,
  ComboboxItemIndicator,
  ComboboxItemText,
  ComboboxLabel,
  ComboboxList,
  ComboboxTrigger,
  ComboboxValueIcon,
} from "@bevelo/react/combobox"
import {
  ArrowRightIcon,
  CheckCircle2Icon,
  CheckIcon,
  ChevronDownIcon,
  CircleIcon,
  XCircleIcon,
} from "lucide-react"

function Example() {
  return (
    <Combobox>
      <div data-slot="stack">
        <ComboboxLabel>Status</ComboboxLabel>
        <div data-slot="row">
          <ComboboxValueIcon />
          <ComboboxInput placeholder="Select a status" />
          <ComboboxTrigger aria-label="Show statuses">
            <ChevronDownIcon aria-hidden="true" />
          </ComboboxTrigger>
        </div>
      </div>
      <ComboboxContent>
        <ComboboxEmpty>No statuses found.</ComboboxEmpty>
        <ComboboxList>
          <ComboboxItem value="backlog" label="Backlog">
            <ComboboxItemIcon>
              <CircleIcon />
            </ComboboxItemIcon>
            <ComboboxItemText />
            <ComboboxItemIndicator>
              <CheckIcon aria-hidden="true" />
            </ComboboxItemIndicator>
          </ComboboxItem>
          <ComboboxItem value="in-progress" label="In progress">
            <ComboboxItemIcon mirror>
              <ArrowRightIcon />
            </ComboboxItemIcon>
            <ComboboxItemText />
            <ComboboxItemIndicator>
              <CheckIcon aria-hidden="true" />
            </ComboboxItemIndicator>
          </ComboboxItem>
          <ComboboxItem value="done" label="Done">
            <ComboboxItemIcon>
              <CheckCircle2Icon />
            </ComboboxItemIcon>
            <ComboboxItemText />
            <ComboboxItemIndicator>
              <CheckIcon aria-hidden="true" />
            </ComboboxItemIndicator>
          </ComboboxItem>
          <ComboboxItem value="canceled" label="Canceled">
            <ComboboxItemIcon>
              <XCircleIcon />
            </ComboboxItemIcon>
            <ComboboxItemText />
            <ComboboxItemIndicator>
              <CheckIcon aria-hidden="true" />
            </ComboboxItemIndicator>
          </ComboboxItem>
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}

export { Example }
