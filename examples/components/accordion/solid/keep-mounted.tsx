// The Solid port of components/accordion/react/keep-mounted.tsx (accordion-keep-mounted): the same
// props and visible behaviour, using @bevelo/solid.
import { Accordion } from "@bevelo/solid";

const items = [
  {
    value: "draft",
    label: "Draft",
    content: ["This section cannot be closed: pressing its trigger does nothing."],
  },
  {
    value: "published",
    label: "Published",
    content: ["Closed panels stay mounted while this one opens."],
  },
];

/** keepMounted + collapsible=false: hidden panels stay, the last open stays. */
export function Example() {
  return (
    <Accordion
      id="accordion-keep-mounted"
      keepMounted
      collapsible={false}
      defaultValue={["draft"]}
      items={items}
    />
  );
}
