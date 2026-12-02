// The Solid port of components/textarea/react/clearable.tsx (textarea-clearable): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Textarea } from "@bevelo/solid";

/** clearable: the button appears with a value; Escape clears from the keyboard. */
export function Example() {
  const [log, setLog] = createSignal("nothing cleared yet");
  return (
    <div class="stack">
      <Textarea
        label="Search notes"
        rows={2}
        clearable
        defaultValue="deploy log"
        onClear={() => setLog("cleared by the component; the host was told")}
      />
      <p data-log>{log()}</p>
    </div>
  );
}
