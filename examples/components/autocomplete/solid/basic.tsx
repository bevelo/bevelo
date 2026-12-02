// The Solid port of components/autocomplete/react/basic.tsx (autocomplete-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Autocomplete } from "@bevelo/solid";

const options = ["Apple", "Apricot", "Banana", "Blueberry", "Cherry", "Date"];

/** Uncontrolled: typing filters the suggestions, choosing one is reported. */
export function Example() {
  const [log, setLog] = createSignal("nothing chosen yet");
  return (
    <div class="stack">
      <Autocomplete label="Fruit" options={options} onChange={setLog} />
      <p data-log>{log()}</p>
    </div>
  );
}
