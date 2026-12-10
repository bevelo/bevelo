// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import { Button } from "@bevelo/react/button"
import { Separator } from "@bevelo/react/separator"
import { Toggle, ToggleGroup } from "@bevelo/react/toggle"
import * as React from "react"
import { createRoot } from "react-dom/client"

function Fixture() {
  const [action, setAction] = React.useState("")
  return (
    <div className="fixture">
      <button>Before</button>
      <Button
        className="button"
        render={<span />}
        onClick={() => setAction("span")}
      >
        Span button
      </Button>
      <Button className="button" disabled render={<a href="#old" />}>
        Old docs
      </Button>
      <Toggle
        className={(state) =>
          `toggle ${state.pressed ? "is-pressed" : "is-unpressed"}`
        }
        onChange={(pressed) => setAction(pressed ? "star" : "unstar")}
      >
        {(state) => (
          <>
            <span aria-hidden="true">{state.pressed ? "★" : "☆"}</span> Star
          </>
        )}
      </Toggle>
      <ToggleGroup
        className="toggle-group"
        aria-label="View"
        defaultValue={["grid"]}
        onChange={(value) => setAction(value.join(", "))}
      >
        <Toggle className="toggle" value="grid" render={<span />}>
          Grid
        </Toggle>
        <Toggle className="toggle" value="list" render={<span />}>
          List
        </Toggle>
      </ToggleGroup>
      <Separator className="rule" render={<hr />} />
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
  component: "toggle-render",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: toggle-render",
  source: "source-kit:apps/playground/src/fixtures/toggle-render/react.tsx",
};
