"use client"

import { Button } from "@bevelo/react/button"
import { ArrowDownToLineIcon, Loader2Icon } from "lucide-react"

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function Example() {
  return (
    <Button onClick={() => wait(1500)} pendingAnnouncement="Saving">
      <ArrowDownToLineIcon data-show="idle" aria-hidden="true" />
      <Loader2Icon
        data-show="pending"
        data-slot="spinner"
        aria-hidden="true"
      />
      Save
    </Button>
  )
}

export { Example }
