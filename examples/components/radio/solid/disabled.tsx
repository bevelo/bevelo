// The Solid port of components/radio/react/disabled.tsx (radio-disabled): the same
// props and visible behaviour, using @bevelo/solid.
import { Radio } from "@bevelo/solid";

const delivery = [
  { value: "standard", label: "Standard, 3 to 5 days" },
  { value: "express", label: "Express, next day" },
  { value: "pickup", label: "Collection", disabled: true },
];
const payment = [
  { value: "card", label: "Card" },
  { value: "invoice", label: "Invoice" },
];

/** Item disabled is skipped; group disabled is aria-disabled with no tab stop. */
export function Example() {
  return (
    <div class="stack">
      <Radio label="Delivery" defaultValue="standard" items={delivery} />
      <Radio label="Payment method" disabled defaultValue="card" items={payment} />
      <p class="muted">
        A disabled item is skipped by movement and clicks; a disabled group is aria-disabled
        and has no tab stop at all.
      </p>
    </div>
  );
}
