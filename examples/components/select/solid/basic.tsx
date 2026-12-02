// The Solid port of components/select/react/basic.tsx (select-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Select } from "@bevelo/solid";

const sizes = [
  { value: "small", label: "Small" },
  { value: "medium", label: "Medium" },
  { value: "large", label: "Large" },
];

/** Uncontrolled with a default and a clear button; every report goes to the log. */
export function Example() {
  const [log, setLog] = createSignal("medium selected");
  return (
    <div class="stack">
      <Select
        label="Size"
        options={sizes}
        defaultValue="medium"
        clearable
        onChange={(value) => setLog("value: " + (value === null || value === undefined ? "cleared" : String(value)))}
        onOpenChange={(open) => setLog(open ? "panel opened" : "panel closed")}
        onClear={() => setLog("cleared through the clear button")}
      />
      <p data-log>{log()}</p>
    </div>
  );
}
