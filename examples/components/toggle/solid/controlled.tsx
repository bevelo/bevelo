// The Solid port of components/toggle/react/controlled.tsx (toggle-controlled): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Toggle } from "@bevelo/solid";

/** Controlled: the host owns the value and can set it without a press. */
export function Example() {
  const [pressed, setPressed] = createSignal(false);
  return (
    <div class="stack">
      <Toggle label="Show outlines" pressed={pressed()} onChange={setPressed} />
      <p data-log>host state: pressed={String(pressed())}</p>
      <button type="button" onClick={() => setPressed((current) => !current)}>
        Change it from the host
      </button>
    </div>
  );
}
