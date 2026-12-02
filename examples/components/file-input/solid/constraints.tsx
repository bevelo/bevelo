// The Solid port of components/file-input/react/constraints.tsx (file-input-constraints): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { FileInput } from "@bevelo/solid";
import { formatFileSize } from "@bevelo/core";

function describe(files: readonly File[]): string {
  return files.length === 0
    ? "nothing chosen yet"
    : files.map((file) => file.name + " (" + formatFileSize(file.size) + ")").join(", ");
}

/** accept and maxSize are one rule for the picker and the drop zone alike. */
export function Example() {
  const [log, setLog] = createSignal("nothing chosen yet");
  return (
    <div class="stack">
      <FileInput
        label="Screenshot"
        accept=".png,.jpg,.jpeg,image/webp"
        maxSize={150000}
        onChange={(files) => setLog(describe(files))}
        onReject={(rejected) =>
          setLog(
            rejected
              .map(
                (item) =>
                  item.file.name +
                  " refused (" +
                  formatFileSize(item.file.size) +
                  "): " +
                  item.reasons.join(", "),
              )
              .join("; "),
          )
        }
      />
      <p class="muted" data-log>{log()}</p>
    </div>
  );
}
