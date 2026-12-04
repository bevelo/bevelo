// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@bevelo/react/hover-card";
import { Popover, PopoverContent, PopoverTrigger } from "@bevelo/react/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@bevelo/react/tooltip";
import * as React from "react";
import { createRoot } from "react-dom/client";
import {
  describeChange,
  hoverPopupsFixture as fixture,
} from "../../../../../e2e/conformance/fixtures/hover-popups";
import "../tooltip/styles.css";

type Change = (payload: unknown, details: { event?: Event }) => void;

// Bevelo has no `onPayloadChange` on Tooltip or HoverCard, no `payload` on
// HoverCardTrigger, no function child on HoverCardContent and no `openOnHover`
// on Popover; those props are passed through as UI SDK writes them, for the
// specs marked fixme.
function Fixture() {
  const [change, setChange] = React.useState("");
  const tooltipPayload = {
    onPayloadChange: ((payload, { event }) =>
      setChange(describeChange("tooltip", `payload ${payload}`, event))) as Change,
  } as object;
  const hoverCardExtra = {
    onPayloadChange: ((payload, { event }) =>
      setChange(describeChange("hover card", `payload ${payload}`, event))) as Change,
  } as object;
  const popoverExtra = { openOnHover: true, delay: 0, closeDelay: 0 } as object;
  return (
    <div className="fixture">
      <button>Before</button>
      <Tooltip
        delayDuration={0}
        onOpenChange={(open, { event }) => open && setChange(describeChange("tooltip", "open", event))}
        {...tooltipPayload}
      >
        {fixture.days.map((day) => (
          <TooltipTrigger key={day} payload={day.toLowerCase()}>
            {day}
          </TooltipTrigger>
        ))}
        <TooltipContent className="tooltip">
          {(state) => `Tip for ${String(state.payload)}`}
        </TooltipContent>
      </Tooltip>
      <HoverCard
        openDelay={0}
        closeDelay={0}
        onOpenChange={(open: boolean, details?: { event?: Event }) =>
          open && setChange(describeChange("hover card", "open", details?.event))
        }
        {...hoverCardExtra}
      >
        {fixture.people.map((person) => (
          <HoverCardTrigger key={person} href={`#${person}`} {...({ payload: person.toLowerCase() } as object)}>
            {person}
          </HoverCardTrigger>
        ))}
        <HoverCardContent className="hover-card">
          {((state: { payload?: unknown }) => `Card for ${String(state.payload)}`) as never}
        </HoverCardContent>
      </HoverCard>
      <Popover
        {...popoverExtra}
        onOpenChange={(open: boolean, details?: { event?: Event }) =>
          open && setChange(describeChange("popover", "open", details?.event))
        }
      >
        <PopoverTrigger>{fixture.popover.trigger}</PopoverTrigger>
        <PopoverContent className="popup">{fixture.popover.content}</PopoverContent>
      </Popover>
      <output role="status" aria-label="Last change">
        {change}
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
