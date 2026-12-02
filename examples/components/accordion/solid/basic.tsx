// The Solid port of components/accordion/react/basic.tsx (accordion-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { Accordion } from "@bevelo/solid";
import type { AccordionItem } from "@bevelo/core";

const items: readonly AccordionItem[] = [
  { value: "shipping", label: "Shipping", content: ["Orders leave the warehouse within two working days."] },
  { value: "returns", label: "Returns", content: ["Anything unopened can come back within 30 days."] },
  { value: "support", label: "Support", content: ["Messages are answered within one working day."] },
];

/** Uncontrolled: defaultValue opens Shipping; every gesture reports the next open set. */
export function Example() {
  return <Accordion id="accordion-basic" defaultValue={["shipping"]} items={items} />;
}
