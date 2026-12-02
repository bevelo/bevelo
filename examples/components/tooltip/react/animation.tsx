"use client"

import { Tooltip, TooltipContent, TooltipTrigger } from "@bevelo/react"
import { ArchiveIcon } from "lucide-react"
import { useLog } from "../../../shared/react/log"

function Example() {
  const log = useLog()

  return (
    <Tooltip onOpenChange={(open) => log(open ? "Opening" : "Closing")}>
      <TooltipTrigger aria-label="Archive">
        <ArchiveIcon aria-hidden="true" />
      </TooltipTrigger>
      <TooltipContent>Archive</TooltipContent>
    </Tooltip>
  )
}

export { Example }
