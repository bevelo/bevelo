// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import {
  Timeline,
  TimelineConnector,
  TimelineDescription,
  TimelineItem,
  TimelineMarker,
  TimelineTime,
  TimelineTitle,
} from "@bevelo/react/timeline"
import { createRoot } from "react-dom/client"
import { mountWhenAsked, perfItems, perfSize } from "../../../tests/fixtures/perf"

// A timeline with many events, each with every part, for the counts specs.
const items = perfItems(perfSize())

function Fixture() {
  return (
    <div className="fixture">
      <button>Before</button>
      <Timeline aria-label="Activity">
        {items.map((item) => (
          <TimelineItem key={item.value}>
            <TimelineMarker />
            <TimelineConnector />
            <TimelineTitle>{item.label}</TimelineTitle>
            <TimelineTime dateTime="2026-11-10">Nov 10</TimelineTime>
            <TimelineDescription>Something happened.</TimelineDescription>
          </TimelineItem>
        ))}
      </Timeline>
      <button>After</button>
    </div>
  )
}

function mount(root: HTMLElement) {
  mountWhenAsked(root, (target) => createRoot(target).render(<Fixture />))
}

export { mount }

// The playground harness metadata for this ported fixture.
export const example = {
  component: "timeline-perf",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: timeline-perf",
  source: "source-kit:apps/playground/src/fixtures/timeline-perf/react.tsx",
};
