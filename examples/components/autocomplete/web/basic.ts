import "@bevelo/web/elements/autocomplete";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const field = document.createElement("ui-autocomplete");
  field.label = "City";
  field.showLabel = true;
  field.options = ["Amsterdam", "Berlin", "Copenhagen", "Dublin", "Edinburgh", "Florence"];
  field.addEventListener("ui-change", (event) => log(root, "accepted: " + event.detail));
  root.append(field);
}
