// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import { Toolbar, ToolbarButton } from "@bevelo/react/toolbar"
import { createRoot } from "react-dom/client"
import { mountWhenAsked, perfItems, perfSize } from "../../../tests/fixtures/perf"

// A toolbar with many buttons for the counts specs.
const items = perfItems(perfSize())

function Fixture() {
  return (
    <div className="fixture">
      <button>Before</button>
      <Toolbar
        className="toolbar"
        aria-label="Formatting"
        style={{ flexWrap: "wrap" }}
      >
        {items.map((item) => (
          <ToolbarButton key={item.value}>{item.label}</ToolbarButton>
        ))}
      </Toolbar>
      <button>After</button>
    </div>
  )
}

function mount(root: HTMLElement) {
  mountWhenAsked(root, (target) => createRoot(target).render(<Fixture />))
}

export { mount }

// The playground harness metadata for this ported fixture.
export const example = {
  component: "toolbar-perf",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: toolbar-perf",
  source: "source-kit:apps/playground/src/fixtures/toolbar-perf/react.tsx",
};
