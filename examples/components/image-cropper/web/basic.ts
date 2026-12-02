import "@bevelo/web/elements/image-cropper";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<bevelo-image-cropper label="Profile photo" src="https://picsum.photos/seed/crop/480/320" aspect="1" shape="round" preview></bevelo-image-cropper>';
  root.querySelector("bevelo-image-cropper")?.addEventListener("bevelo-change", () => log(root, "crop changed"));
}
