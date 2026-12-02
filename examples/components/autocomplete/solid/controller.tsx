// The Solid port of components/autocomplete/react/controller.tsx (autocomplete-controller):
// the same props and visible behaviour, using @bevelo/solid.
import { Autocomplete, createAutocompleteController } from "@bevelo/solid";

const fruits = [
  "Apple", "Apricot", "Avocado", "Banana", "Blackberry", "Blueberry", "Cherry", "Grape",
  "Lemon", "Mango", "Orange", "Peach", "Pear", "Pineapple", "Strawberry",
];

export function Example() {
  const fruit = createAutocompleteController();
  return (
    <div data-slot="stack">
      <div data-slot="controls">
        <button type="button" data-size="sm" onClick={() => fruit.open()}>Open</button>
        <button type="button" data-size="sm" onClick={() => fruit.setValue("Pea")}>Type “Pea”</button>
        <button type="button" data-size="sm" onClick={() => fruit.clear()}>Clear</button>
        <button type="button" data-size="sm" onClick={() => fruit.focus()}>Focus</button>
      </div>
      <Autocomplete label="Fruit" showLabel options={fruits} emptyText="No fruits found." controller={fruit} />
    </div>
  );
}
