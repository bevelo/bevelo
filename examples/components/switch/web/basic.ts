import "@bevelo/web/elements/switch";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="stack"><bevelo-switch label="Wi-Fi" default-checked></bevelo-switch></div>';
  const toggle = root.querySelector("bevelo-switch") as HTMLElement;
  toggle.addEventListener("bevelo-change", (event) => {
    log(root, "checked=" + String((event as CustomEvent).detail));
  });
}
