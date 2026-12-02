import "@bevelo/web/elements/autocomplete";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const field = document.createElement("bevelo-autocomplete");
  field.label = "City";
  field.showLabel = true;
  field.options = ["Amsterdam", "Berlin", "Copenhagen", "Dublin", "Edinburgh", "Florence"];
  field.addEventListener("bevelo-change", (event) => log(root, "accepted: " + event.detail));
  root.append(field);
}
