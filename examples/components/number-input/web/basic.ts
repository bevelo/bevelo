import "@bevelo/web/elements/number-input";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<ui-number-input label="Guests" name="guests" default-value="2" min="1" max="8" step="1"></ui-number-input>';
  root.querySelector("ui-number-input")?.addEventListener("ui-change", (event) => {
    log(root, "guests: " + String(event.detail));
  });
}
