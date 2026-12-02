import "@bevelo/web/elements/color-picker";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const picker = document.createElement("bevelo-color-picker");
  picker.label = "Accent colour";
  picker.setAttribute("name", "accent");
  picker.defaultValue = "#3b82f6";
  picker.presets = ["#ef4444", "#f59e0b", "#10b981", "#3b82f6", "#8b5cf6"];
  picker.addEventListener("bevelo-change", (event) => log(root, "colour: " + event.detail));
  root.append(picker);
}
