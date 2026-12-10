// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import {
  Resizable,
  ResizableHandle,
  ResizablePanel,
} from "@bevelo/react/resizable"
import * as React from "react"
import { createRoot } from "react-dom/client"

// How often the first panel's children rendered, for specs that check a drag
// renders nothing that doesn't read the size.
const counts = { renders: 0 }
Object.assign(window, { panelRenders: counts })

function Fixture() {
  const [action, setAction] = React.useState("")
  return (
    <div className="fixture">
      <button>Before</button>
      <Resizable
        className="resizable"
        onLayoutCommit={(layout) =>
          setAction(`layout:${layout.map(Math.round)}`)
        }
      >
        <ResizablePanel
          defaultSize={30}
          collapsible
          minSize={10}
          className="resizable-panel"
          role="group"
          aria-label="Files"
        >
          {(state) => {
            counts.renders++
            return (
              <span className="panel-state">
                {state.collapsed ? "Collapsed" : "Open"}
              </span>
            )
          }}
        </ResizablePanel>
        <ResizableHandle
          render={<span />}
          aria-label="Resize files"
          className={(state) =>
            `resizable-handle ${state.dragging ? "is-dragging" : "is-idle"}`
          }
        />
        <ResizablePanel
          className="resizable-panel"
          role="group"
          aria-label="Editor"
        >
          {(state) => (
            <span className="panel-size">{Math.round(state.size)}</span>
          )}
        </ResizablePanel>
      </Resizable>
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

export { Fixture, mount }

// The playground harness metadata for this ported fixture.
export const example = {
  component: "resizable-render",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: resizable-render",
  source: "source-kit:apps/playground/src/fixtures/resizable-render/react.tsx",
};
