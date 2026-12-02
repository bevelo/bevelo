// The Solid port of components/accordion/react/controlled.tsx (accordion-controlled): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Accordion } from "@bevelo/solid";

const items = [
  { value: "shipping", label: "Shipping", content: ["Orders leave the warehouse within two working days."] },
  { value: "returns", label: "Returns", content: ["Anything unopened can come back within 30 days."] },
  { value: "support", label: "Support", content: ["Messages are answered within one working day."] },
];

/** Controlled: the host owns the open set and closes it from outside. */
export function Example() {
  const [open, setOpen] = createSignal<string[]>(["returns"]);
  return (
    <div class="stack">
      <Accordion
        id="accordion-controlled"
        value={open()}
        items={items}
        onChange={setOpen}
      />
      <div class="row">
        <button type="button" onClick={() => setOpen([])}>
          Close all
        </button>
        <p data-log>open: {open().length === 0 ? "none" : open().join(", ")}</p>
      </div>
    </div>
  );
}
