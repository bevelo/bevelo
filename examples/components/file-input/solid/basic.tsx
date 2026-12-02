// The Solid port of components/file-input/react/basic.tsx (file-input-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { FileInput } from "@bevelo/solid";

/** Uncontrolled: choosing or dropping files is reported, refusals included. */
export function Example() {
  const [log, setLog] = createSignal("no files chosen");
  return (
    <div class="stack">
      <FileInput
        label="Attachment"
        onChange={(files) =>
          setLog(files.length === 0 ? "no files chosen" : files.map((file) => file.name).join(", "))
        }
        onReject={(rejected) =>
          setLog(
            rejected.map((item) => item.file.name + " refused: " + item.reasons.join(", ")).join("; "),
          )
        }
      />
      <p class="muted" data-log>{log()}</p>
    </div>
  );
}
