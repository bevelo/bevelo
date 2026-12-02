import "@bevelo/web/elements/pagination";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML = '<ui-pagination label="Results pages" page-count="12" default-page="4"></ui-pagination>';
  root.querySelector("ui-pagination")?.addEventListener("ui-change", (event) => {
    log(root, "page " + event.detail);
  });
}
