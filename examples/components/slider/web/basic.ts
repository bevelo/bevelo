import "@ui-kit/web/elements/slider";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="stack"><ui-slider label="Volume" default-value="30" step="5"></ui-slider></div>';
  const slider = root.querySelector("ui-slider") as HTMLElement;
  slider.addEventListener("ui-change", (event) => {
    log(root, "value: " + String((event as CustomEvent).detail));
  });
}
