import "@bevelo/web/elements/checkbox";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="stack"><bevelo-checkbox label="Email me a weekly summary" default-checked></bevelo-checkbox></div>';
  const checkbox = root.querySelector("bevelo-checkbox") as HTMLElement;
  checkbox.addEventListener("bevelo-change", (event) => {
    const checked = (event as CustomEvent).detail as boolean;
    log(root, "Last reported: " + (checked ? "checked" : "unchecked"));
  });
}
