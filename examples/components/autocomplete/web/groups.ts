import "@bevelo/web/elements/autocomplete";
import { UiAutocompleteElement } from "@bevelo/web/elements/autocomplete";
import type { AutocompleteItem } from "@bevelo/web/elements/autocomplete";

const fruitGroups: AutocompleteItem[] = [
  { type: "group", label: "Tree fruits", items: ["Apple", "Apricot", "Cherry", "Lemon", "Peach", "Pear"] },
  { type: "separator" },
  { type: "group", label: "Berries", items: ["Blackberry", "Blueberry", "Grape", "Strawberry"] },
  { type: "separator" },
  { type: "group", label: "Tropical", items: ["Avocado", "Banana", "Mango", "Pineapple"] },
];

export function mount(root: HTMLElement) {
  const field = new UiAutocompleteElement();
  field.label = "Fruit";
  field.showLabel = true;
  field.renderEmpty = () => "No fruits found.";
  (field as unknown as { items: AutocompleteItem[] }).items = fruitGroups;
  root.append(field);
}
