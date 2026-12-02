// The Solid port of components/input/react/basic.tsx (input-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Input } from "@bevelo/solid";

/** Uncontrolled: the input owns its value, the host only reads the reports. */
export function Example() {
  const [log, setLog] = createSignal("nothing typed yet");
  return (
    <div class="stack">
      <Input
        label="Search"
        type="search"
        placeholder="Type and press Enter"
        autocomplete="off"
        onChange={(value) => setLog(value === "" ? "empty" : value)}
        onEnter={(value) => setLog("submitted " + value)}
      />
      <p class="muted" data-log>{log()}</p>
    </div>
  );
}
