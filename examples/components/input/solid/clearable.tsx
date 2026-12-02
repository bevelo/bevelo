// The Solid port of components/input/react/clearable.tsx (input-clearable): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Input } from "@bevelo/solid";

/** clearable: the button and Escape share the clear path and its report. */
export function Example() {
  const [log, setLog] = createSignal("nothing cleared yet");
  return (
    <div class="stack">
      <Input
        label="Nickname"
        defaultValue="ada"
        clearable
        onChange={(value) => setLog(value === "" ? "empty" : value)}
        onClear={() => setLog("cleared")}
      />
      <p class="muted" data-log>{log()}</p>
    </div>
  );
}
