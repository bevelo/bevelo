import "@bevelo/web/elements/tooltip";
import { UiTooltipElement } from "@bevelo/web/elements/tooltip";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.textContent = "Save";
  const tooltip = new UiTooltipElement();
  tooltip.label = "Saves your changes to this document";
  tooltip.defaultOpen = true;
  tooltip.anchor = () => trigger;
  let wired = false;
  tooltip.addEventListener("bevelo-open-change", (event) => {
    const open = (event as CustomEvent).detail === true;
    if (open && !wired) {
      wired = true;
      setTimeout(() => {
        const panel = document.querySelector('[role="tooltip"]:not([hidden])');
        if (panel !== null && panel.id !== "") {
          trigger.setAttribute("aria-describedby", panel.id);
        }
      }, 0);
    }
    log(root, "tooltip " + (open ? "open" : "closed"));
  });
  trigger.addEventListener("pointerenter", () => tooltip.api.show());
  trigger.addEventListener("pointerleave", () => tooltip.api.hide());
  trigger.addEventListener("focus", () => tooltip.api.show());
  trigger.addEventListener("blur", () => tooltip.api.hide());
  root.append(trigger, tooltip);
}
