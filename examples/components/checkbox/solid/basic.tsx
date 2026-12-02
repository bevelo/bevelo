// The Solid port of components/checkbox/react/basic.tsx (checkbox-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Checkbox } from "@bevelo/solid";

/** Uncontrolled: defaultChecked starts it, the callback reports what it became. */
export function Example() {
  const [last, setLast] = createSignal("checked");
  return (
    <div class="stack">
      <Checkbox
        label="Email me a weekly summary"
        defaultChecked
        onChange={(checked) => setLast(checked ? "checked" : "unchecked")}
      />
      <p class="muted" data-log>Last reported: {last()}</p>
    </div>
  );
}
