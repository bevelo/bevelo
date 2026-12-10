// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
  DialogViewport,
} from "@bevelo/react/dialog"
import * as React from "react"
import { createRoot } from "react-dom/client"
import {
  dialogViewportContentOptions,
  dialogViewportFixture,
  dialogViewportOptions,
  dialogViewportWrapped,
} from "../../../tests/fixtures/dialog-viewport"
import { recordOpenChange } from "../sdk-dialog/shared"

const { nested } = dialogViewportFixture

function Fixture() {
  const page = (
    <DialogContent className="dialog-page">
      <DialogTitle className="title">{dialogViewportFixture.title}</DialogTitle>
      <p className="long">{dialogViewportFixture.long}</p>
      <Dialog
        onOpenChange={(open, details) =>
          recordOpenChange("nested", open, details)
        }
      >
        <DialogTrigger>{nested.trigger}</DialogTrigger>
        <DialogContent className="dialog">
          <DialogTitle className="title">{nested.title}</DialogTitle>
          <DialogClose>{nested.close}</DialogClose>
        </DialogContent>
      </Dialog>
      <DialogClose>{dialogViewportFixture.close}</DialogClose>
    </DialogContent>
  )
  return (
    <div className="fixture">
      <button>Before</button>
      <Dialog
        {...dialogViewportOptions()}
        onOpenChange={(open, details) =>
          recordOpenChange("dialog", open, details)
        }
      >
        <DialogTrigger>{dialogViewportFixture.trigger}</DialogTrigger>
        <DialogBackdrop className="dialog-backdrop" />
        <DialogViewport
          className="dialog-viewport"
          {...dialogViewportContentOptions()}
        >
          {dialogViewportWrapped() ? (
            <div className="dialog-center">{page}</div>
          ) : (
            page
          )}
        </DialogViewport>
      </Dialog>
      <button>After</button>
    </div>
  )
}

function mount(root: HTMLElement) {
  createRoot(root).render(
    <React.StrictMode>
      <Fixture />
    </React.StrictMode>
  )
}

export { Fixture, mount }

// The playground harness metadata for this ported fixture.
export const example = {
  component: "dialog-viewport",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: dialog-viewport",
  source: "source-kit:apps/playground/src/fixtures/dialog-viewport/react.tsx",
};
