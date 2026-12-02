import "@bevelo/web/elements/icon-button";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="row">' +
    '<bevelo-icon-button label="Copy link"><span aria-hidden="true">⧉</span></bevelo-icon-button>' +
    '<bevelo-icon-button label="Delete" variant="ghost" disabled><span aria-hidden="true">×</span></bevelo-icon-button>' +
    "</div>";
  root.querySelector("bevelo-icon-button")?.addEventListener("bevelo-click", () => log(root, "link copied"));
}
