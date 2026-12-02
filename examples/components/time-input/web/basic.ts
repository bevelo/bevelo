import "@bevelo/web/elements/time-input";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const time = document.createElement("bevelo-time-input");
  time.label = "Meeting time";
  time.minuteStep = 15;
  time.defaultValue = { hour: 9, minute: 30 };
  time.addEventListener("bevelo-change", (event) => {
    const value = event.detail;
    log(root, value === undefined ? "cleared" : value.hour + ":" + String(value.minute).padStart(2, "0"));
  });
  root.append(time);
}
