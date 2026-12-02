import "@bevelo/web/elements/sortable-engine";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const engine = document.createElement("ui-sortable-engine");
  engine.label = "Columns";
  engine.items = ["name", "email", "role", "status"];
  engine.handleOnly = true;
  engine.addEventListener("ui-sort-change", (event) => {
    engine.items = event.detail;
    log(root, "order: " + event.detail.join(", "));
  });
  root.append(engine);
}
