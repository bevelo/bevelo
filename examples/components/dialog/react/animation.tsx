"use client"

import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@bevelo/react"
import { useLog } from "../../../shared/react/log"

function Example() {
  const log = useLog()
  return (
    <Dialog onOpenChange={(open) => log(open ? "Opening" : "Closing")}>
      <DialogTrigger>Slide In</DialogTrigger>
      <DialogBackdrop />
      <DialogContent>
        <div data-slot="stack">
          <DialogTitle>Slide and fade</DialogTitle>
          <DialogDescription>
            300ms in and out. Focus returns as soon as it starts closing.
          </DialogDescription>
        </div>
        <div data-slot="row">
          <DialogClose data-variant="solid">Close</DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export { Example }
