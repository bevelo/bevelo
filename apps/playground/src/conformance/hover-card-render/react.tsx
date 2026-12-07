import { HoverCard, HoverCardContent, HoverCardTrigger } from "@bevelo/react/hover-card";
import { createRoot } from "react-dom/client";
import "../tooltip/styles.css";

// The trigger renders as a link through `render`, which receives the part's state,
// and its class name follows the same state. The card's `render` replaces its panel.
function Fixture() {
  return (
    <div className="fixture">
      <button>Before</button>
      <HoverCard openDelay={100} closeDelay={100} render={<section aria-label="Repository" />}>
        <HoverCardTrigger
          href="#repo"
          className={(state) => (state.open ? "is-open" : "is-closed")}
          render={(props, state) => (
            <a {...props}>
              bevelo <span aria-hidden="true">{state.open ? "▲" : "▼"}</span>
            </a>
          )}
        />
        <HoverCardContent className="hover-card">A headless UI kit.</HoverCardContent>
      </HoverCard>
      <button>After</button>
    </div>
  );
}

function mount(root: HTMLElement) {
  createRoot(root).render(<Fixture />);
}

export { mount };
