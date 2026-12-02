import "@bevelo/web/elements/listbox";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const listbox = document.createElement("bevelo-listbox");
  listbox.label = "Toppings";
  listbox.multiple = true;
  listbox.options = [
    { value: "cheese", label: "Cheese" },
    { value: "mushroom", label: "Mushroom" },
    { value: "olive", label: "Olive" },
    { value: "pepper", label: "Pepper" },
  ];
  listbox.defaultValue = ["cheese"];
  listbox.addEventListener("bevelo-change", (event) => {
    const values = Array.isArray(event.detail) ? event.detail : [event.detail];
    log(root, "selected: " + values.join(", "));
  });
  root.append(listbox);
}
