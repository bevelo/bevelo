import "@bevelo/web/elements/slider";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="stack"><bevelo-slider label="Volume" default-value="30" step="5"></bevelo-slider></div>';
  const slider = root.querySelector("bevelo-slider") as HTMLElement;
  slider.addEventListener("bevelo-change", (event) => {
    log(root, "value: " + String((event as CustomEvent).detail));
  });
}
