// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@bevelo/react/dialog";
import { createRoot } from "react-dom/client";
import "../menu/styles.css";
import "../dialog/styles.css";

function Fixture() {
  return (
    <div className="fixture">
      <button>Before</button>
      <Dialog>
        <DialogTrigger
          className={((state: { open: boolean }) => (state.open ? "is-open" : "is-closed")) as never}
          render={(props, state) => (
            <button {...props}>
              Shipping <span aria-hidden="true">{state.open ? "▲" : "▼"}</span>
            </button>
          )}
        />
        <DialogBackdrop className="dialog-backdrop" {...({ render: <section /> } as object)} />
        <DialogContent
          className={((state: { open: boolean }) => `dialog ${state.open ? "is-open" : "is-closed"}`) as never}
        >
          <DialogTitle render={<h3 />}>Shipping</DialogTitle>
          <DialogDescription {...({ render: <div /> } as object)}>Arrives in two days.</DialogDescription>
          <DialogClose render={<a href="#done" />}>Done</DialogClose>
        </DialogContent>
      </Dialog>
      <button>After</button>
    </div>
  );
}

function mount(root: HTMLElement) {
  createRoot(root).render(<Fixture />);
}

export { mount };
