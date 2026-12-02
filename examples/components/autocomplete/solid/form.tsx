// The Solid port of components/autocomplete/react/form.tsx (autocomplete-form): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Autocomplete } from "@bevelo/solid";

const fruits = [
  "Apple", "Apricot", "Avocado", "Banana", "Blackberry", "Blueberry", "Cherry", "Grape",
  "Lemon", "Mango", "Orange", "Peach", "Pear", "Pineapple", "Strawberry",
];

export function Example() {
  const [log, setLog] = createSignal("");
  const submitted = (event: SubmitEvent): void => {
    event.preventDefault();
    const data = [...new FormData(event.currentTarget as HTMLFormElement)].map(
      ([name, value]) => `${name}=${String(value)}`,
    );
    setLog(`Submitted ${data.join("&")}`);
  };
  return (
    <form id="order" data-slot="stack" onSubmit={submitted}>
      <Autocomplete
        label="Fruit"
        showLabel
        name="fruit"
        form="order"
        required
        defaultValue="Apple"
        options={fruits}
        emptyText="No fruits found."
      />
      <p>Any fruit, listed or not.</p>
      <div data-slot="row">
        <button type="submit" data-variant="solid">Submit</button>
        <button type="reset">Reset</button>
      </div>
      <p data-log>{log()}</p>
    </form>
  );
}
