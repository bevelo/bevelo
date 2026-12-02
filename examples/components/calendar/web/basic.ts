import "@bevelo/web/elements/calendar";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const calendar = document.createElement("bevelo-calendar");
  calendar.label = "Pick a day";
  calendar.header = true;
  calendar.defaultMonth = { year: 2026, month: 5, day: 1 };
  calendar.addEventListener("bevelo-select", (event) => {
    calendar.selected = event.detail;
    log(root, "selected " + event.detail.year + "-" + event.detail.month + "-" + event.detail.day);
  });
  root.append(calendar);
}
