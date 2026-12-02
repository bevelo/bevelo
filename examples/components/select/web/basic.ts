import "@bevelo/web/elements/select";
import { UiSelectElement } from "@bevelo/web/elements/select";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const select = new UiSelectElement();
  select.label = "Size";
  select.defaultValue = "medium";
  select.clearable = true;
  select.options = [
    { value: "small", label: "Small" },
    { value: "medium", label: "Medium" },
    { value: "large", label: "Large" },
  ];
  select.addEventListener("bevelo-change", (event) => {
    const value = (event as CustomEvent).detail;
    log(root, "value: " + (value === undefined || value === null ? "cleared" : String(value)));
  });
  select.addEventListener("bevelo-open-change", (event) => {
    log(root, (event as CustomEvent).detail === true ? "panel opened" : "panel closed");
  });
  select.addEventListener("bevelo-clear", () => log(root, "cleared through the ×"));
  root.append(select);
}
