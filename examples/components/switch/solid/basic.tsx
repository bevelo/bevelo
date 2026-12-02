// The Solid port of components/switch/react/basic.tsx (switch-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Switch } from "@bevelo/solid";

/** Uncontrolled: onChange reports the state the switch moved to. */
export function Example() {
  const [log, setLog] = createSignal("nothing toggled yet");
  return (
    <div class="stack">
      <Switch label="Wi-Fi" defaultChecked onChange={(checked) => setLog("checked=" + checked)} />
      <p data-log>{log()}</p>
    </div>
  );
}
