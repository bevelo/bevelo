import "@bevelo/web/elements/select";
import { UiSelectElement } from "@bevelo/web/elements/select";
import type { SelectApi } from "@bevelo/web/elements/select";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const select = new UiSelectElement();
  select.label = "Status";
  select.placeholder = "Select a status";
  select.options = [
    { value: "backlog", label: "Backlog" },
    { value: "todo", label: "Todo" },
    { value: "in-progress", label: "In Progress" },
    { value: "done", label: "Done" },
  ];
  const api = (): SelectApi => select.api as SelectApi;
  const controls = document.createElement("div");
  controls.dataset["slot"] = "controls";
  const button = (text: string, run: () => void): void => {
    const element = document.createElement("button");
    element.type = "button";
    element.textContent = text;
    element.addEventListener("click", run);
    controls.append(element);
  };
  button("Open and Wait", () => {
    api().open();
    log(root, `Opened, with ${String(api().getValue() ?? "nothing")}`);
  });
  button("Mark Done", () => api().setValue("done"));
  button("Clear", () => api().clear());
  button("Focus", () => api().focus());
  root.append(controls, select);
}
