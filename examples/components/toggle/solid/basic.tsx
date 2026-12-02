// The Solid port of components/toggle/react/basic.tsx (toggle-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Toggle } from "@bevelo/solid";

/** Uncontrolled: onChange reports the state the toggle moved to. */
export function Example() {
  const [log, setLog] = createSignal("never pressed");
  return (
    <div class="stack">
      <Toggle label="Pin to top" onChange={(pressed) => setLog("pressed=" + pressed)} />
      <p data-log>{log()}</p>
    </div>
  );
}
