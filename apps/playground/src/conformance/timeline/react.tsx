// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import {
  Timeline,
  TimelineConnector,
  TimelineDescription,
  TimelineItem,
  TimelineMarker,
  TimelineTime,
  TimelineTitle,
  createTimelineController,
} from "@bevelo/react/timeline";
import * as React from "react";
import { createRoot } from "react-dom/client";
import {
  advance,
  timelineFixture as f,
  timelineOptions,
  type TimelineFixtureEvent,
} from "../../../../../e2e/conformance/fixtures/timeline";
import "./styles.css";

const controller = createTimelineController();

function Fixture() {
  const [events, setEvents] = React.useState<readonly TimelineFixtureEvent[]>(
    f.events as readonly TimelineFixtureEvent[],
  );
  return (
    <div className="fixture">
      <button>Before</button>
      <Timeline
        className="timeline"
        aria-label={f.label}
        controller={controller}
        {...timelineOptions()}
      >
        {events.map((event) => (
          <TimelineItem key={event.value} value={event.value} status={event.status}>
            <TimelineMarker />
            <TimelineConnector />
            <TimelineTitle>{event.title}</TimelineTitle>
            <TimelineTime dateTime={event.dateTime}>{event.time}</TimelineTime>
            <TimelineDescription>{event.description}</TimelineDescription>
            {event.link && <a href={event.link.href}>{event.link.label}</a>}
          </TimelineItem>
        ))}
      </Timeline>
      <button>After</button>
      <button onClick={() => setEvents([f.added, ...events])}>Add Event</button>
      <button onClick={() => setEvents([...events].reverse())}>Reverse</button>
      <button onClick={() => controller.focus("shipped")}>Focus Current</button>
      <button onClick={() => setEvents(advance(events))}>Advance</button>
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
