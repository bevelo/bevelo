// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import { Toolbar, ToolbarButton, ToolbarSeparator } from "@bevelo/react/toolbar"
import * as React from "react"
import { createRoot } from "react-dom/client"

// How many times each item's content rendered, so specs can check that moving
// focus renders only the items whose tab stop moved.
const renders: Record<string, number> = {}
;(window as unknown as { __renders: typeof renders }).__renders = renders

const counted = (name: string) => () => {
  renders[name] = (renders[name] ?? 0) + 1
  return name
}

function Fixture() {
  const [action, setAction] = React.useState("")
  return (
    <div className="fixture">
      <button>Before</button>
      <Toolbar className="toolbar" aria-label="Tools">
        <ToolbarButton render={<span />} onClick={() => setAction("span")}>
          {counted("Span tool")}
        </ToolbarButton>
        <ToolbarButton onClick={() => setAction("cut")}>
          {counted("Cut")}
        </ToolbarButton>
        <ToolbarButton onClick={() => setAction("copy")}>
          {counted("Copy")}
        </ToolbarButton>
        <ToolbarSeparator className="rule" render={<hr />} />
        <ToolbarButton
          disabled
          className={(state) => (state.disabled ? "is-disabled" : "is-enabled")}
          render={<a href="#old" />}
        >
          Old docs
        </ToolbarButton>
      </Toolbar>
      <button>After</button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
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

export { mount }

// The playground harness metadata for this ported fixture.
export const example = {
  component: "toolbar-render",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: toolbar-render",
  source: "source-kit:apps/playground/src/fixtures/toolbar-render/react.tsx",
};
