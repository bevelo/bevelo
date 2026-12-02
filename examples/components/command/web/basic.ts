import "@bevelo/web/elements/command";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const palette = document.createElement("ui-command");
  palette.label = "Command palette";
  palette.placeholder = "Type a command";
  palette.groups = [
    {
      id: "navigation",
      label: "Navigation",
      items: [
        { id: "inbox", label: "Go to inbox", shortcut: "G I" },
        { id: "settings", label: "Open settings" },
      ],
    },
    { id: "actions", label: "Actions", items: [{ id: "new", label: "New document", shortcut: "Ctrl+N" }] },
  ];
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Open the palette";
  button.addEventListener("click", () => {
    palette.open = true;
  });
  palette.addEventListener("ui-open-change", (event) => {
    palette.open = event.detail[0];
  });
  palette.addEventListener("ui-run", (event) => {
    palette.open = false;
    log(root, "ran " + event.detail);
  });
  root.append(button, palette);
}
