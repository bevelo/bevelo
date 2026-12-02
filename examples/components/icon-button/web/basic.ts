import "@bevelo/web/elements/icon-button";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="row">' +
    '<ui-icon-button label="Copy link"><span aria-hidden="true">⧉</span></ui-icon-button>' +
    '<ui-icon-button label="Delete" variant="ghost" disabled><span aria-hidden="true">×</span></ui-icon-button>' +
    "</div>";
  root.querySelector("ui-icon-button")?.addEventListener("ui-click", () => log(root, "link copied"));
}
