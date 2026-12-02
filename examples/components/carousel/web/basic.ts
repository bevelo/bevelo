import "@bevelo/web/elements/carousel";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<bevelo-carousel label="Featured" loop>' +
    '<div class="muted">Slide one</div><div class="muted">Slide two</div><div class="muted">Slide three</div>' +
    "</bevelo-carousel>";
  root.querySelector("bevelo-carousel")?.addEventListener("bevelo-change", (event) => log(root, "slide " + (event.detail + 1)));
}
