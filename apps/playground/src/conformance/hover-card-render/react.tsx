// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@bevelo/react/hover-card";
import { createRoot } from "react-dom/client";
import "../tooltip/styles.css";

// Bevelo's HoverCardTrigger takes no `render` and a string className, and the
// card's `render` is a prop of the root, which the content reads.
function Fixture() {
  return (
    <div className="fixture">
      <button>Before</button>
      <HoverCard openDelay={100} closeDelay={100} render={<section aria-label="Repository" />}>
        <HoverCardTrigger href="#repo">
          bevelo <span aria-hidden="true">▼</span>
        </HoverCardTrigger>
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
