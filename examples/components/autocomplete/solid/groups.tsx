// The Solid port of components/autocomplete/react/groups.tsx (autocomplete-groups): the same
// props and visible behaviour, using @bevelo/solid.
import { Autocomplete } from "@bevelo/solid";
import type { AutocompleteItem } from "@bevelo/solid";

const fruitGroups: AutocompleteItem[] = [
  { type: "group", label: "Tree fruits", items: ["Apple", "Apricot", "Cherry", "Lemon", "Peach", "Pear"] },
  { type: "separator" },
  { type: "group", label: "Berries", items: ["Blackberry", "Blueberry", "Grape", "Strawberry"] },
  { type: "separator" },
  { type: "group", label: "Tropical", items: ["Avocado", "Banana", "Mango", "Pineapple"] },
];

export function Example() {
  return <Autocomplete label="Fruit" showLabel items={fruitGroups} emptyText="No fruits found." />;
}
