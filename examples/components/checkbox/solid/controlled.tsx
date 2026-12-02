// The Solid port of components/checkbox/react/controlled.tsx (checkbox-controlled): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Checkbox } from "@bevelo/solid";

/** Controlled: the prop is the value; the report only asks for the next one. */
export function Example() {
  const [accepted, setAccepted] = createSignal(false);
  return (
    <div class="stack">
      <Checkbox label="I accept the terms" checked={accepted()} onChange={setAccepted} />
      <p class="muted" data-log>accepted: {String(accepted())}</p>
    </div>
  );
}
