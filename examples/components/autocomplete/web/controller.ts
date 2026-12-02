import "@bevelo/web/elements/autocomplete";
import { UiAutocompleteElement } from "@bevelo/web/elements/autocomplete";
import type { AutocompleteApi } from "@bevelo/web/elements/autocomplete";

const fruits = [
  "Apple", "Apricot", "Avocado", "Banana", "Blackberry", "Blueberry", "Cherry", "Grape",
  "Lemon", "Mango", "Orange", "Peach", "Pear", "Pineapple", "Strawberry",
];

export function mount(root: HTMLElement) {
  const field = new UiAutocompleteElement();
  field.label = "Fruit";
  field.showLabel = true;
  field.options = fruits;
  const api = (): AutocompleteApi => field.api as AutocompleteApi;
  const controls = document.createElement("div");
  controls.dataset["slot"] = "controls";
  const button = (text: string, run: () => void): void => {
    const element = document.createElement("button");
    element.type = "button";
    element.dataset["size"] = "sm";
    element.textContent = text;
    element.addEventListener("click", run);
    controls.append(element);
  };
  button("Open", () => api().open());
  button("Type “Pea”", () => api().setValue("Pea"));
  button("Clear", () => api().clear());
  button("Focus", () => api().focus());
  root.append(controls, field);
}
