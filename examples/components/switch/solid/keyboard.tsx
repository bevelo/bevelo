// The Solid port of components/switch/react/keyboard.tsx (switch-keyboard): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Switch } from "@bevelo/solid";

/** Space toggles and reports; Enter never reaches the click handler. */
export function Example() {
  const [log, setLog] = createSignal("nothing toggled yet");
  return (
    <div class="stack">
      <Switch
        label="Night shift"
        onChange={(checked) => setLog("changed to " + (checked ? "on" : "off"))}
      />
      <p data-log>{log()}</p>
      <p class="muted">
        Focus it, then press Space: the log changes. Press Enter: nothing is reported.
      </p>
    </div>
  );
}
