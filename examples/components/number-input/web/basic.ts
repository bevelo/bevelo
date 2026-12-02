import "@bevelo/web/elements/number-input";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<bevelo-number-input label="Guests" name="guests" default-value="2" min="1" max="8" step="1"></bevelo-number-input>';
  root.querySelector("bevelo-number-input")?.addEventListener("bevelo-change", (event) => {
    log(root, "guests: " + String(event.detail));
  });
}
