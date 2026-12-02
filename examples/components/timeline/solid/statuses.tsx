// The Solid port of components/timeline/react/statuses.tsx (timeline-statuses): the same
// props and visible behaviour, using @bevelo/solid.
import { Timeline } from "@bevelo/solid";
import type { TimelineItem } from "@bevelo/core";

const items: readonly TimelineItem[] = [
  { id: "done", title: "Read the file", description: "18,204 rows parsed.", status: "complete" },
  { id: "running", title: "Writing contacts", description: "11,900 of 18,204 written.", status: "active" },
  { id: "queued", title: "Writing companies", description: "Waits for contacts to finish.", status: "pending" },
  { id: "failed", title: "Deduplicate", description: "Stopped: 214 rows share one email.", status: "error" },
];

export function Example() {
  return <Timeline label="Import run" items={items} />;
}
