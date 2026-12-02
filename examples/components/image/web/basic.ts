import "@bevelo/web/elements/image";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="row">' +
    '<bevelo-image src="https://picsum.photos/seed/bevelo/160/120" alt="A landscape" width="160" height="120"></bevelo-image>' +
    '<bevelo-image src="/missing.png" alt="Missing photo" width="160" height="120"><span slot="fallback">No image</span></bevelo-image>' +
    "</div>";
  for (const image of root.querySelectorAll("bevelo-image")) {
    image.addEventListener("bevelo-status-change", (event) => log(root, image.alt + ": " + event.detail));
  }
}
