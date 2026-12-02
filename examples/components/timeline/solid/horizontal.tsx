// The Solid port of components/timeline/react/horizontal.tsx (timeline-horizontal): the same
// props and visible behaviour, using @bevelo/solid.
import { Timeline } from "@bevelo/solid";
import type { TimelineItem } from "@bevelo/core";

const items: readonly TimelineItem[] = [
  { id: "placed", title: "Placed", time: "10:02", status: "complete" },
  { id: "packed", title: "Packed", time: "13:40", status: "complete" },
  { id: "shipped", title: "Shipped", time: "17:15", status: "active" },
  { id: "delivered", title: "Delivered", status: "pending" },
];

export function Example() {
  return <Timeline label="Order stages" orientation="horizontal" items={items} />;
}
