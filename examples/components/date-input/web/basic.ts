import "@bevelo/web/elements/date-input";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const date = document.createElement("ui-date-input");
  date.label = "Start date";
  date.setAttribute("name", "start");
  date.defaultValue = { year: 2026, month: 3, day: 14 };
  date.addEventListener("ui-change", (event) => {
    const value = event.detail;
    log(root, value === undefined ? "no date" : value.year + "-" + value.month + "-" + value.day);
  });
  date.addEventListener("ui-invalid", () => log(root, "not a date"));
  root.append(date);
}
