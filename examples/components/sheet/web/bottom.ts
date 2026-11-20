import "@ui-kit/web/elements/button";
import "@ui-kit/web/elements/sheet";
import { UiSheetElement } from "@ui-kit/web/elements/sheet";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const sheet = new UiSheetElement();
  sheet.label = "Filters";
  sheet.description = "Narrow the results below.";
  sheet.side = "bottom";
  sheet.innerHTML =
    '<div class="stack"><ui-button label="Apply filters"></ui-button></div>';
  sheet.addEventListener("ui-open-change", (event) => {
    const [open, reason] = (event as CustomEvent).detail as [boolean, string];
    log(root, "onOpenChange(" + open + ', "' + reason + '")');
  });
  const openButton = document.createElement("button");
  openButton.type = "button";
  openButton.textContent = "Open filters";
  openButton.addEventListener("click", () => sheet.api.open());
  root.append(openButton, sheet);
}
