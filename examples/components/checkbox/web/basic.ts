import "@bevelo/web/elements/checkbox";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="stack"><ui-checkbox label="Email me a weekly summary" default-checked></ui-checkbox></div>';
  const checkbox = root.querySelector("ui-checkbox") as HTMLElement;
  checkbox.addEventListener("ui-change", (event) => {
    const checked = (event as CustomEvent).detail as boolean;
    log(root, "Last reported: " + (checked ? "checked" : "unchecked"));
  });
}
