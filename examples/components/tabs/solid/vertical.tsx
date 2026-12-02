// The Solid port of components/tabs/react/vertical.tsx (tabs-vertical): the same
// props and visible behaviour, using @bevelo/solid.
import { Tabs } from "@bevelo/solid";

const items = [
  { value: "build", label: "Build", content: [{ tag: "p", children: ["Passed in 3 minutes 40 seconds."] }] },
  { value: "test", label: "Test", content: [{ tag: "p", children: ["Two flaky specs were retried and passed."] }] },
  { value: "deploy", label: "Deploy", content: [{ tag: "p", children: ["Waiting for an approver."] }] },
];

/** Vertical: the vertical arrows move, the horizontal ones are ignored. */
export function Example() {
  return <Tabs label="Release stages" orientation="vertical" defaultValue="build" items={items} />;
}
