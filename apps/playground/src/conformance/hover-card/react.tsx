// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import {
  HoverCard,
  HoverCardArrow,
  HoverCardContent,
  HoverCardTrigger,
} from "@bevelo/react/hover-card";
import * as React from "react";
import { createRoot } from "react-dom/client";
import {
  hoverCardContentOptions,
  hoverCardFixture,
  hoverCardOptions,
} from "../../../../../e2e/conformance/fixtures/hover-card";
import "../tooltip/styles.css";

// The fixture's hover card options under HoverCard's names: `delay` is `openDelay`.
function beveloOptions() {
  const { delay, container, ...rest } = hoverCardOptions();
  return { openDelay: delay, ...rest, ...(container ? { container } : {}) };
}

function Fixture() {
  const [action, setAction] = React.useState("");
  const fixture = hoverCardFixture;
  return (
    <div className="fixture">
      <button>Before</button>
      <HoverCard
        {...beveloOptions()}
        onOpenChange={(open: boolean, details?: { reason?: string }) =>
          setAction(`${open ? "open" : "close"}: ${details?.reason}`)
        }
      >
        <HoverCardTrigger href={fixture.href}>{fixture.trigger}</HoverCardTrigger>
        <HoverCardContent className="hover-card" {...hoverCardContentOptions()}>
          <HoverCardArrow className="arrow" />
          <p>
            <strong>{fixture.name}</strong>
          </p>
          <p>{fixture.bio}</p>
          <a href={fixture.linkHref}>{fixture.link}</a>
        </HoverCardContent>
      </HoverCard>
      <button>After</button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
    </div>
  );
}

function mount(root: HTMLElement) {
  createRoot(root).render(
    <React.StrictMode>
      <Fixture />
    </React.StrictMode>,
  );
}

export { Fixture, mount };
