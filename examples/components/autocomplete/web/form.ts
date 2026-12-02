import "@bevelo/web/elements/autocomplete";
import { UiAutocompleteElement } from "@bevelo/web/elements/autocomplete";
import { log } from "../../../mount/web-log";

const fruits = [
  "Apple", "Apricot", "Avocado", "Banana", "Blackberry", "Blueberry", "Cherry", "Grape",
  "Lemon", "Mango", "Orange", "Peach", "Pear", "Pineapple", "Strawberry",
];

export function mount(root: HTMLElement) {
  const form = document.createElement("form");
  form.id = "order";
  form.dataset["slot"] = "stack";
  const field = new UiAutocompleteElement();
  field.label = "Fruit";
  field.showLabel = true;
  field.options = fruits;
  field.setAttribute("name", "fruit");
  field.setAttribute("required", "");
  field.setAttribute("default-value", "Apple");
  const submit = document.createElement("button");
  submit.type = "submit";
  submit.textContent = "Submit";
  const reset = document.createElement("button");
  reset.type = "reset";
  reset.textContent = "Reset";
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = [...new FormData(form)].map(([name, value]) => `${name}=${String(value)}`);
    log(root, `Submitted ${data.join("&")}`);
  });
  form.append(field, submit, reset);
  root.append(form);
}
