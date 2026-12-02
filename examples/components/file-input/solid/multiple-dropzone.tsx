// The Solid port of components/file-input/react/multiple-dropzone.tsx (file-input-multiple-dropzone): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { FileInput } from "@bevelo/solid";

/** multiple keeps every accepted file; dropzone adds the drag target. */
export function Example() {
  const [log, setLog] = createSignal("no files chosen");
  return (
    <div class="stack">
      <FileInput
        label="Evidence"
        multiple
        dropzone
        onChange={(files) =>
          setLog(files.length === 0 ? "no files chosen" : files.map((file) => file.name).join(", "))
        }
      />
      <p class="muted" data-log>{log()}</p>
    </div>
  );
}
