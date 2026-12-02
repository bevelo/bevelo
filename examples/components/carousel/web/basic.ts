import "@bevelo/web/elements/carousel";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<ui-carousel label="Featured" loop>' +
    '<div class="muted">Slide one</div><div class="muted">Slide two</div><div class="muted">Slide three</div>' +
    "</ui-carousel>";
  root.querySelector("ui-carousel")?.addEventListener("ui-change", (event) => log(root, "slide " + (event.detail + 1)));
}
