"use client"

import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "@bevelo/react"
import { useLog } from "../../../shared/react/log"

function Example() {
  const log = useLog()

  return (
    <Popover onOpenChange={(open) => log(open ? "Opening" : "Closing")}>
      <PopoverTrigger>What's New</PopoverTrigger>
      <PopoverContent>
        <PopoverTitle>What's new</PopoverTitle>
        <PopoverDescription>
          Comments now support threads and reactions.
        </PopoverDescription>
        <div data-slot="row">
          <PopoverClose data-variant="solid">Got It</PopoverClose>
        </div>
      </PopoverContent>
    </Popover>
  )
}

export { Example }
