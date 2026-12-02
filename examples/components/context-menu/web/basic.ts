import "@bevelo/web/elements/context-menu";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const menu = document.createElement("bevelo-context-menu");
  menu.label = "File actions";
  menu.items = [
    { id: "open", label: "Open" },
    { id: "rename", label: "Rename" },
    { id: "delete", label: "Delete" },
  ];
  const region = document.createElement("div");
  region.className = "muted";
  region.style.padding = "24px";
  region.style.border = "1px dashed currentColor";
  region.textContent = "Right click this area";
  menu.append(region);
  menu.addEventListener("bevelo-select", (event) => log(root, "chose " + event.detail));
  root.append(menu);
}
