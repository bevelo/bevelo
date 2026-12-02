// The Solid port of components/timeline/react/basic.tsx (timeline-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { Timeline } from "@bevelo/solid";
import type { TimelineItem } from "@bevelo/core";

const items: readonly TimelineItem[] = [
  {
    id: "scheduled",
    title: "Release scheduled",
    description: "Tag v2.4.0 was cut from main.",
    time: "08:40",
    status: "complete",
  },
  {
    id: "migrated",
    title: "Database migrated",
    description: "Twelve migrations applied without a lock timeout.",
    time: "08:52",
    status: "complete",
  },
  {
    id: "deploying",
    title: "Deploying web",
    description: "Three of five instances are on the new build.",
    time: "09:03",
    status: "active",
  },
  { id: "verify", title: "Verify smoke tests", time: "09:15", status: "pending" },
];

/** A status is a value the host passes; the timeline renders it, it does not decide it. */
export function Example() {
  return <Timeline label="Deployment history" items={items} />;
}
