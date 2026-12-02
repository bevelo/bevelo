import "@bevelo/web/elements/sortable";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const list = document.createElement("bevelo-sortable");
  list.label = "Priorities";
  list.items = ["design", "build", "ship"];
  list.innerHTML = "<span>Design review</span><span>Build the feature</span><span>Ship it</span>";
  list.addEventListener("bevelo-sort-change", (event) => log(root, "order: " + event.detail.join(", ")));
  root.append(list);
}
