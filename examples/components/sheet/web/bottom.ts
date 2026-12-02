import "@bevelo/web/elements/button";
import "@bevelo/web/elements/sheet";
import { UiSheetElement } from "@bevelo/web/elements/sheet";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const sheet = new UiSheetElement();
  sheet.label = "Filters";
  sheet.description = "Narrow the results below.";
  sheet.side = "bottom";
  sheet.innerHTML =
    '<div class="stack"><bevelo-button label="Apply filters"></bevelo-button></div>';
  sheet.addEventListener("bevelo-open-change", (event) => {
    const [open, reason] = (event as CustomEvent).detail as [boolean, string];
    log(root, "onOpenChange(" + open + ', "' + reason + '")');
  });
  const openButton = document.createElement("button");
  openButton.type = "button";
  openButton.textContent = "Open filters";
  openButton.addEventListener("click", () => sheet.api.open());
  root.append(openButton, sheet);
}
