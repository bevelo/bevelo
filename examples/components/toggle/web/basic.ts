import "@bevelo/web/elements/toggle";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="stack"><bevelo-toggle label="Pin to top"></bevelo-toggle></div>';
  const toggle = root.querySelector("bevelo-toggle") as HTMLElement;
  toggle.addEventListener("bevelo-change", (event) => {
    log(root, "pressed=" + String((event as CustomEvent).detail));
  });
}
