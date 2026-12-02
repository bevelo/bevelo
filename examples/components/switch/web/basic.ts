import "@bevelo/web/elements/switch";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="stack"><ui-switch label="Wi-Fi" default-checked></ui-switch></div>';
  const toggle = root.querySelector("ui-switch") as HTMLElement;
  toggle.addEventListener("ui-change", (event) => {
    log(root, "checked=" + String((event as CustomEvent).detail));
  });
}
