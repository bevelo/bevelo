import "@bevelo/web/elements/toolbar";
import type { UiToolbarApi } from "@bevelo/web/elements/toolbar";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const focusButton = document.createElement("button");
  focusButton.type = "button";
  focusButton.textContent = "Focus Toolbar";
  const toolbar = document.createElement("bevelo-toolbar");
  toolbar.label = "Notes formatting";
  toolbar.items = [
    { value: "bold", label: "Bold" },
    { value: "italic", label: "Italic" },
    { value: "link", label: "Insert link" },
  ];
  const notes = document.createElement("textarea");
  notes.setAttribute("aria-label", "Notes");
  notes.placeholder = "Type, then press Alt+F10";
  const focusToolbar = (): void => (toolbar.api as UiToolbarApi).focus();
  focusButton.addEventListener("click", focusToolbar);
  notes.addEventListener("keydown", (event) => {
    if (event.altKey && event.key === "F10") {
      event.preventDefault();
      focusToolbar();
    }
  });
  toolbar.addEventListener("bevelo-click", (event) => log(root, "pressed " + event.detail));
  root.append(focusButton, toolbar, notes);
}
