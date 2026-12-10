// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@bevelo/react/hover-card"
import { Popover, PopoverContent, PopoverTrigger } from "@bevelo/react/popover"
import { Tooltip, TooltipContent, TooltipTrigger } from "@bevelo/react/tooltip"
import * as React from "react"
import { createRoot } from "react-dom/client"
import {
  describeChange,
  hoverPopupsFixture as fixture,
} from "../../../tests/fixtures/hover-popups"

function Fixture() {
  const [change, setChange] = React.useState("")
  return (
    <div className="fixture">
      <button>Before</button>
      <Tooltip
        delay={0}
        onOpenChange={(open, { event }) =>
          open && setChange(describeChange("tooltip", "open", event))
        }
        onPayloadChange={(payload, { event }) =>
          setChange(describeChange("tooltip", `payload ${payload}`, event))
        }
      >
        {fixture.days.map((day) => (
          <TooltipTrigger key={day} payload={day.toLowerCase()}>
            {day}
          </TooltipTrigger>
        ))}
        <TooltipContent className="tooltip">
          {(state) => `Tip for ${state.payload}`}
        </TooltipContent>
      </Tooltip>
      <HoverCard
        delay={0}
        closeDelay={0}
        onOpenChange={(open, { event }) =>
          open && setChange(describeChange("hover card", "open", event))
        }
        onPayloadChange={(payload, { event }) =>
          setChange(describeChange("hover card", `payload ${payload}`, event))
        }
      >
        {fixture.people.map((person) => (
          <HoverCardTrigger
            key={person}
            href={`#${person}`}
            payload={person.toLowerCase()}
          >
            {person}
          </HoverCardTrigger>
        ))}
        <HoverCardContent className="hover-card">
          {(state) => `Card for ${state.payload}`}
        </HoverCardContent>
      </HoverCard>
      <Popover
        openOnHover
        delay={0}
        closeDelay={0}
        onOpenChange={(open, { event }) =>
          open && setChange(describeChange("popover", "open", event))
        }
      >
        <PopoverTrigger>{fixture.popover.trigger}</PopoverTrigger>
        <PopoverContent className="popup">
          {fixture.popover.content}
        </PopoverContent>
      </Popover>
      <output role="status" aria-label="Last change">
        {change}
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
  component: "hover-popups",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: hover-popups",
  source: "source-kit:apps/playground/src/fixtures/hover-popups/react.tsx",
};
