import "@bevelo/web/elements/menu";
import { UiMenuElement } from "@bevelo/web/elements/menu";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.textContent = "Actions";
  const menu = new UiMenuElement();
  menu.label = "Actions";
  menu.anchor = () => trigger;
  menu.items = [
    {
      id: "project",
      label: "Project",
      kind: "group",
      children: [
        { id: "rename", label: "Rename", shortcut: "F2" },
        { id: "duplicate", label: "Duplicate", shortcut: "Ctrl+D" },
        { id: "archive", label: "Archive", shortcut: "Ctrl+Shift+A" },
      ],
    },
    { id: "separator-1", label: "", kind: "separator" },
    { id: "delete", label: "Delete", disabled: true },
  ];
  trigger.addEventListener("click", () => menu.api.toggle());
  menu.addEventListener("bevelo-select", (event) => {
    log(root, "chose " + ((event as CustomEvent).detail as string));
  });
  root.append(trigger, menu);
}
