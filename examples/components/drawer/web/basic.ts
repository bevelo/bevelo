import "@bevelo/web/elements/drawer";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<bevelo-drawer-trigger for="filters-drawer"><button type="button">Filters</button></bevelo-drawer-trigger>' +
    '<bevelo-drawer id="filters-drawer" label="Filters" description="Narrow the results." side="right">' +
    "<p>Price, rating and availability filters go here.</p>" +
    '<bevelo-drawer-close><button type="button">Done</button></bevelo-drawer-close>' +
    "</bevelo-drawer>";
  root.querySelector("bevelo-drawer")?.addEventListener("bevelo-open-change", (event) => {
    log(root, event.detail ? "drawer opened" : "drawer closed");
  });
}
