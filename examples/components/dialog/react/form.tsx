// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
"use client"

import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@bevelo/react"
import { Field, FieldLabel } from "@bevelo/react/field"
import { Input } from "@bevelo/react/input"
import { useLog } from "../../../shared/react/log"

function Example() {
  const log = useLog()
  return (
    <Dialog
      onOpenChange={(open, details) => {
        if (!open) {
          log(
            details.returnValue
              ? `Saved as ${details.returnValue}`
              : `Closed (${details.reason})`
          )
        }
      }}
    >
      <DialogTrigger>New Article</DialogTrigger>
      <DialogBackdrop />
      <DialogContent>
        <div data-slot="stack">
          <DialogTitle>New article</DialogTitle>
          <DialogDescription>
            Save it as a draft or publish it now.
          </DialogDescription>
        </div>
        <form data-slot="stack" method="dialog">
          <Field>
            <FieldLabel>Title</FieldLabel>
            <Input required defaultValue="Shipping updates for spring" />
          </Field>
          <div data-slot="row">
            <button type="submit" value="draft">
              Save Draft
            </button>
            <button data-variant="solid" type="submit" value="published">
              Publish
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export { Example }
