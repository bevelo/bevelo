// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@bevelo/react/hover-card"
import { createRoot } from "react-dom/client"

function Fixture() {
  return (
    <div className="fixture">
      <button>Before</button>
      <HoverCard delay={100} closeDelay={100}>
        <HoverCardTrigger
          href="#repo"
          className={(state) => (state.open ? "is-open" : "is-closed")}
          render={(props, state) => (
            <a {...props}>
              source-kit <span aria-hidden="true">{state.open ? "▲" : "▼"}</span>
            </a>
          )}
        />
        <HoverCardContent
          className="hover-card"
          render={<section aria-label="Repository" />}
        >
          A headless UI kit.
        </HoverCardContent>
      </HoverCard>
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
  component: "hover-card-render",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: hover-card-render",
  source: "source-kit:apps/playground/src/fixtures/hover-card-render/react.tsx",
};
