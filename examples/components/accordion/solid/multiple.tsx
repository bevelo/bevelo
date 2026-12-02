// The Solid port of components/accordion/react/multiple.tsx (accordion-multiple): the same
// props and visible behaviour, using @bevelo/solid.
import { Accordion } from "@bevelo/solid";

const items = [
  { value: "shipping", label: "Shipping", content: ["Orders leave the warehouse within two working days."] },
  { value: "returns", label: "Returns", content: ["Anything unopened can come back within 30 days."] },
  { value: "support", label: "Support", content: ["Messages are answered within one working day."] },
];

/** multiple: the open set keeps every value, not just the first. */
export function Example() {
  return (
    <Accordion
      id="accordion-multiple"
      type="multiple"
      defaultValue={["shipping", "returns"]}
      items={items}
    />
  );
}
