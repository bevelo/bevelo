import "@bevelo/web/elements/trigger-menu";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const menu = document.createElement("bevelo-trigger-menu");
  menu.triggerLabel = "Actions";
  menu.items = [
    { id: "duplicate", label: "Duplicate", shortcut: "Ctrl+D" },
    { id: "archive", label: "Archive" },
    { id: "delete", label: "Delete" },
  ];
  menu.addEventListener("bevelo-select", (event) => log(root, "chose " + event.detail));
  root.append(menu);
}
