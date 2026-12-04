import "@bevelo/web/elements/date-picker";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const picker = document.createElement("bevelo-date-picker");
  picker.label = "Due date";
  picker.clearable = true;
  picker.setAttribute("name", "due");
  picker.presets = [
    { label: "Start of May", value: { year: 2026, month: 5, day: 1 } },
    { label: "End of May", value: { year: 2026, month: 5, day: 31 } },
  ];
  picker.addEventListener("bevelo-change", (event) => {
    const [date] = event.detail;
    log(root, date === undefined ? "cleared" : "due " + date.year + "-" + date.month + "-" + date.day);
  });
  root.append(picker);
}
