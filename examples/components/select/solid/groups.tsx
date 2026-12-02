// The Solid port of components/select/react/groups.tsx (select-groups): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Select } from "@bevelo/solid";

const produce = [
  { value: "apple", label: "Apple", group: "Fruit" },
  { value: "pear", label: "Pear", group: "Fruit" },
  { value: "carrot", label: "Carrot", group: "Vegetables" },
  { value: "leek", label: "Leek", group: "Vegetables" },
];

/** Grouped rows sit in labelled groups; disabled rows cannot be chosen. */
export function Example() {
  const [log, setLog] = createSignal("nothing chosen");
  return (
    <div class="stack">
      <Select
        label="Produce"
        options={produce}
        placeholder="Pick one"
        placement="bottom-start"
        onChange={(value) => setLog(value === undefined ? "nothing chosen" : String(value))}
      />
      <p data-log>{log()}</p>
    </div>
  );
}
