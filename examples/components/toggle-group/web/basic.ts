import "@bevelo/web/elements/toggle-group";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const group = document.createElement("bevelo-toggle-group");
  group.label = "Text style";
  group.type = "multiple";
  group.items = [
    { value: "bold", label: "Bold" },
    { value: "italic", label: "Italic" },
    { value: "underline", label: "Underline" },
  ];
  group.defaultValue = ["bold"];
  group.addEventListener("bevelo-change", (event) => {
    const pressed = Array.isArray(event.detail) ? event.detail : [event.detail];
    log(root, "pressed: " + (pressed.join(", ") || "none"));
  });
  root.append(group);
}
