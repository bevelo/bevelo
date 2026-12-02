import "@bevelo/web/elements/pagination";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML = '<bevelo-pagination label="Results pages" page-count="12" default-page="4"></bevelo-pagination>';
  root.querySelector("bevelo-pagination")?.addEventListener("bevelo-change", (event) => {
    log(root, "page " + event.detail);
  });
}
