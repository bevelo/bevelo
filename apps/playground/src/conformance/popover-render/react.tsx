// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@bevelo/react/popover";
import { createRoot } from "react-dom/client";
import "../menu/styles.css";
import "../popover/styles.css";

function Fixture() {
  return (
    <div className="fixture">
      <button>Before</button>
      <Popover>
        <PopoverTrigger
          className={((state: { open: boolean }) => (state.open ? "is-open" : "is-closed")) as never}
          render={(props, state) => (
            <button {...props}>
              Details <span aria-hidden="true">{state.open ? "▲" : "▼"}</span>
            </button>
          )}
        />
        <PopoverContent className="popup">
          <PopoverTitle render={<h3 />}>Shipping</PopoverTitle>
          <PopoverClose render={<a href="#done" />}>Done</PopoverClose>
        </PopoverContent>
      </Popover>
      <button>After</button>
    </div>
  );
}

function mount(root: HTMLElement) {
  createRoot(root).render(<Fixture />);
}

export { mount };
