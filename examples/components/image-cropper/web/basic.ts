import "@bevelo/web/elements/image-cropper";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<ui-image-cropper label="Profile photo" src="https://picsum.photos/seed/crop/480/320" aspect="1" shape="round" preview></ui-image-cropper>';
  root.querySelector("ui-image-cropper")?.addEventListener("ui-change", () => log(root, "crop changed"));
}
