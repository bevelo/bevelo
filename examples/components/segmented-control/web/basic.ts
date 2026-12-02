import "@bevelo/web/elements/segmented-control";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const control = document.createElement("bevelo-segmented-control");
  control.label = "View";
  control.items = [
    { value: "list", label: "List" },
    { value: "grid", label: "Grid" },
    { value: "map", label: "Map" },
  ];
  control.defaultValue = "list";
  control.addEventListener("bevelo-change", (event) => log(root, "view: " + event.detail));
  root.append(control);
}
