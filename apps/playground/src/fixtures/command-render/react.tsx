// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import {
  Command,
  CommandInput,
  CommandItem,
  CommandList,
} from "@bevelo/react/command"
import * as React from "react"
import { createRoot } from "react-dom/client"
import { commandFixture as f } from "../../../tests/fixtures/command"

// Parts rendered as other elements, with render functions and class names of state.
function Fixture() {
  const [action, setAction] = React.useState("")
  return (
    <div className="fixture">
      <button>Before</button>
      <Command
        className={(state) => `command ${state.page ? "is-paged" : "is-first"}`}
        onRun={(value) => setAction(`action:${value}`)}
      >
        <CommandInput className="input" aria-label={f.input} />
        <CommandList className="command-list">
          <CommandItem
            className="item"
            value="docs"
            render={<a href="#docs" />}
          >
            Docs
          </CommandItem>
          {f.groups[0].items.slice(0, 2).map((item) => (
            <CommandItem
              key={item.value}
              className={(state) =>
                `item ${state.highlighted ? "is-highlighted" : ""}`
              }
              value={item.value}
              label={item.label}
              render={(props, state) => (
                <div {...props}>
                  {item.label}
                  {state.highlighted ? " ←" : ""}
                </div>
              )}
            />
          ))}
        </CommandList>
      </Command>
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
  component: "command-render",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: command-render",
  source: "source-kit:apps/playground/src/fixtures/command-render/react.tsx",
};
