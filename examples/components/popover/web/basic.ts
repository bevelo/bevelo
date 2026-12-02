import "@bevelo/web/elements/popover";
import { UiPopoverElement } from "@bevelo/web/elements/popover";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.textContent = "Show details";
  const popover = new UiPopoverElement();
  popover.label = "Delivery details";
  popover.anchor = () => trigger;
  popover.innerHTML =
    '<p>Dispatched on Tuesday. Two of the three parcels are on the van.</p><a href="#popover-basic">Track it</a>';
  trigger.addEventListener("click", () => popover.api.toggle());
  popover.addEventListener("bevelo-open-change", (event) => {
    log(root, "panel: " + ((event as CustomEvent).detail as boolean ? "open" : "closed by the user"));
  });
  root.append(trigger, popover);
}
