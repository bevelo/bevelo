import "@bevelo/web/elements/drawer";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<ui-drawer-trigger for="filters-drawer"><button type="button">Filters</button></ui-drawer-trigger>' +
    '<ui-drawer id="filters-drawer" label="Filters" description="Narrow the results." side="right">' +
    "<p>Price, rating and availability filters go here.</p>" +
    '<ui-drawer-close><button type="button">Done</button></ui-drawer-close>' +
    "</ui-drawer>";
  root.querySelector("ui-drawer")?.addEventListener("ui-open-change", (event) => {
    log(root, event.detail ? "drawer opened" : "drawer closed");
  });
}
