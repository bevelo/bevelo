import "@bevelo/web/elements/toggle";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="stack"><ui-toggle label="Pin to top"></ui-toggle></div>';
  const toggle = root.querySelector("ui-toggle") as HTMLElement;
  toggle.addEventListener("ui-change", (event) => {
    log(root, "pressed=" + String((event as CustomEvent).detail));
  });
}
