import "@bevelo/web/elements/image";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="row">' +
    '<ui-image src="https://picsum.photos/seed/bevelo/160/120" alt="A landscape" width="160" height="120"></ui-image>' +
    '<ui-image src="/missing.png" alt="Missing photo" width="160" height="120"><span slot="fallback">No image</span></ui-image>' +
    "</div>";
  for (const image of root.querySelectorAll("ui-image")) {
    image.addEventListener("ui-status-change", (event) => log(root, image.alt + ": " + event.detail));
  }
}
