// The Solid port of components/select/react/multiple.tsx (select-multiple): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Select } from "@bevelo/solid";

const toppings = [
  { value: "cheese", label: "Cheese" },
  { value: "mushroom", label: "Mushroom" },
  { value: "olive", label: "Olive" },
  { value: "pepper", label: "Pepper" },
  { value: "anchovy", label: "Anchovy (out of stock)", disabled: true },
];

/** multiple: Enter, Space and clicks toggle the row and keep the panel open. */
export function Example() {
  const [log, setLog] = createSignal("nothing chosen");
  return (
    <div class="stack">
      <Select
        label="Toppings"
        multiple
        options={toppings}
        placeholder="Choose toppings"
        onChange={(value) =>
          setLog(Array.isArray(value) && value.length > 0 ? value.join(", ") : "nothing chosen")
        }
      />
      <p data-log>{log()}</p>
    </div>
  );
}
