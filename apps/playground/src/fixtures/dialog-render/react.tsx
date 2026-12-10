// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@bevelo/react/dialog"
import { createRoot } from "react-dom/client"

function Fixture() {
  return (
    <div className="fixture">
      <button>Before</button>
      <Dialog>
        <DialogTrigger
          className={(state) => (state.open ? "is-open" : "is-closed")}
          render={(props, state) => (
            <button {...props}>
              Shipping <span aria-hidden="true">{state.open ? "▲" : "▼"}</span>
            </button>
          )}
        />
        <DialogBackdrop className="dialog-backdrop" render={<section />} />
        <DialogContent
          className={(state) =>
            `dialog ${state.open ? "is-open" : "is-closed"}`
          }
        >
          <DialogTitle render={<h3 />}>Shipping</DialogTitle>
          <DialogDescription render={<div />}>
            Arrives in two days.
          </DialogDescription>
          <DialogClose render={<a href="#done" />}>Done</DialogClose>
        </DialogContent>
      </Dialog>
      <button>After</button>
    </div>
  )
}

function mount(root: HTMLElement) {
  createRoot(root).render(<Fixture />)
}

export { mount }

// The playground harness metadata for this ported fixture.
export const example = {
  component: "dialog-render",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: dialog-render",
  source: "source-kit:apps/playground/src/fixtures/dialog-render/react.tsx",
};
