// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@bevelo/react/popover"
import { createRoot } from "react-dom/client"

function Fixture() {
  return (
    <div className="fixture">
      <button>Before</button>
      <Popover>
        <PopoverTrigger
          className={(state) => (state.open ? "is-open" : "is-closed")}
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
  )
}

function mount(root: HTMLElement) {
  createRoot(root).render(<Fixture />)
}

export { mount }

// The playground harness metadata for this ported fixture.
export const example = {
  component: "popover-render",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: popover-render",
  source: "source-kit:apps/playground/src/fixtures/popover-render/react.tsx",
};
