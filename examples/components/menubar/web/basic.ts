import "@bevelo/web/elements/menubar";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const bar = document.createElement("ui-menubar");
  bar.label = "Editor";
  bar.items = [
    { value: "file", label: "File" },
    { value: "edit", label: "Edit" },
    { value: "view", label: "View" },
  ];
  bar.addEventListener("ui-menu-open", (event) => log(root, "open the " + event.detail + " menu"));
  bar.addEventListener("ui-menu-close", () => log(root, "menu closed"));
  root.append(bar);
}
