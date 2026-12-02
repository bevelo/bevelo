// The Solid port of components/textarea/react/basic.tsx (textarea-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Textarea } from "@bevelo/solid";

/** Uncontrolled: Enter is reported, the textarea keeps its own text. */
export function Example() {
  const [log, setLog] = createSignal("no Enter yet");
  return (
    <div class="stack">
      <Textarea
        label="Release notes"
        placeholder="What changed?"
        rows={4}
        onEnter={(value) =>
          setLog(value === "" ? "Enter on an empty field" : "Enter with " + value.length + " characters")
        }
      />
      <p data-log>{log()}</p>
    </div>
  );
}
