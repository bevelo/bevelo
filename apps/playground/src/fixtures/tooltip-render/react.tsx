// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import { Tooltip, TooltipContent, TooltipTrigger } from "@bevelo/react/tooltip"
import { createRoot } from "react-dom/client"

function Fixture() {
  return (
    <div className="fixture tooltip-page">
      <button>Before</button>
      <Tooltip delay={100}>
        <TooltipTrigger render={<a href="#docs" />}>Docs</TooltipTrigger>
        <TooltipContent className="tooltip">Read the docs</TooltipContent>
      </Tooltip>
      <Tooltip delay={100}>
        <TooltipTrigger
          className={(state) => (state.open ? "is-open" : "is-closed")}
          render={(props, state) => (
            <button {...props}>
              Status <span aria-hidden="true">{state.open ? "●" : "○"}</span>
            </button>
          )}
        />
        <TooltipContent
          className={(state) => (state.open ? "tooltip is-open" : "tooltip")}
        >
          All systems normal
        </TooltipContent>
      </Tooltip>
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
  component: "tooltip-render",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: tooltip-render",
  source: "source-kit:apps/playground/src/fixtures/tooltip-render/react.tsx",
};
