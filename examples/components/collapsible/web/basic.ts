import "@bevelo/web/elements/collapsible";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<ui-collapsible label="Shipping details">' +
    "<p>Orders ship within two working days. Tracking arrives by email.</p>" +
    "</ui-collapsible>";
  root.querySelector("ui-collapsible")?.addEventListener("ui-open-change", (event) => {
    log(root, event.detail ? "expanded" : "collapsed");
  });
}
