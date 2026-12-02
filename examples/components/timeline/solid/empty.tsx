// The Solid port of components/timeline/react/empty.tsx (timeline-empty): the same
// props and visible behaviour, using @bevelo/solid.
import { Timeline } from "@bevelo/solid";
import type { TimelineItem } from "@bevelo/core";

const items: readonly TimelineItem[] = [];

/** The component renders an empty ordered list; the host owns the empty message. */
export function Example() {
  return (
    <div class="stack">
      <Timeline label="Deployment history" items={items} />
      <p class="muted">No deployments yet. Nothing is rendered for the list itself.</p>
    </div>
  );
}
