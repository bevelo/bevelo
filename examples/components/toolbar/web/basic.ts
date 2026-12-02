import "@bevelo/web/elements/toolbar";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const toolbar = document.createElement("bevelo-toolbar");
  toolbar.label = "Formatting";
  toolbar.items = [
    { value: "bold", label: "Bold" },
    { value: "italic", label: "Italic" },
    { kind: "separator", value: "sep" },
    { kind: "link", value: "help", label: "Help", href: "#help" },
  ];
  toolbar.addEventListener("bevelo-click", (event) => log(root, "pressed " + event.detail));
  root.append(toolbar);
}
