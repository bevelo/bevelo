// The Solid port of components/switch/react/controlled.tsx (switch-controlled): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Switch } from "@bevelo/solid";

/** Controlled: the prop is the value; the host button sets it directly. */
export function Example() {
  const [checked, setChecked] = createSignal(false);
  return (
    <div class="stack">
      <Switch
        label="Send anonymous usage data"
        checked={checked()}
        onChange={setChecked}
      />
      <p data-log>host state: checked={String(checked())}</p>
      <button type="button" onClick={() => setChecked(true)}>
        Turn on from the host
      </button>
    </div>
  );
}
