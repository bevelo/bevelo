// The Solid port of components/accordion/react/disabled.tsx (accordion-disabled): the same
// props and visible behaviour, using @bevelo/solid.
import { Accordion } from "@bevelo/solid";

const items = [
  { value: "account", label: "Account", content: ["Name, email and password."] },
  {
    value: "access",
    label: "Access log (disabled)",
    disabled: true,
    content: ["Only an owner can read this."],
  },
  { value: "billing", label: "Billing", content: ["Invoices and payment methods."] },
];
const locked = [
  { value: "one", label: "Section one", content: ["The whole accordion is off."] },
  { value: "two", label: "Section two", content: ["Nothing here can be opened."] },
];

/** Item disabled is skipped by movement; root disabled leaves no tab stop. */
export function Example() {
  return (
    <div class="stack">
      <Accordion id="accordion-item-disabled" items={items} />
      <Accordion id="accordion-root-disabled" disabled defaultValue={["one"]} items={locked} />
    </div>
  );
}
