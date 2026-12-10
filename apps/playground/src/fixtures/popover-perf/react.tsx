// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
} from "@bevelo/react/popover"
import { createRoot } from "react-dom/client"
import { perfItems, perfModal, perfSize } from "../../../tests/fixtures/perf"

// Many popovers on one page, like a row action in every row of a table, for
// the counts specs. Only the first one is opened. ?modal opens them modal.
const items = perfItems(perfSize())
const modal = perfModal()

function Fixture() {
  return (
    <div className="fixture" style={{ flexWrap: "wrap" }}>
      <button>Before</button>
      {items.map((item) => (
        <Popover key={item.value} modal={modal}>
          <PopoverTrigger>{item.label}</PopoverTrigger>
          <PopoverContent className="popup" aria-label={item.label}>
            {item.label} details.
            <PopoverClose>Close</PopoverClose>
          </PopoverContent>
        </Popover>
      ))}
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
  component: "popover-perf",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: popover-perf",
  source: "source-kit:apps/playground/src/fixtures/popover-perf/react.tsx",
};
