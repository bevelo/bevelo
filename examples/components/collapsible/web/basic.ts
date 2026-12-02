import "@bevelo/web/elements/collapsible";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<bevelo-collapsible label="Shipping details">' +
    "<p>Orders ship within two working days. Tracking arrives by email.</p>" +
    "</bevelo-collapsible>";
  root.querySelector("bevelo-collapsible")?.addEventListener("bevelo-open-change", (event) => {
    log(root, event.detail ? "expanded" : "collapsed");
  });
}
