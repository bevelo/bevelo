import "@bevelo/web/elements/accordion";
import { UiAccordionElement } from "@bevelo/web/elements/accordion";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const accordion = new UiAccordionElement();
  accordion.id = "accordion-basic";
  accordion.defaultValue = ["shipping"];
  accordion.items = [
    {
      value: "shipping",
      label: "Shipping",
      content: ["Orders leave the warehouse within two working days."],
    },
    {
      value: "returns",
      label: "Returns",
      content: ["Anything unopened can come back within 30 days."],
    },
    {
      value: "support",
      label: "Support",
      content: ["Messages are answered within one working day."],
    },
  ];
  accordion.addEventListener("bevelo-change", (event) => {
    log(root, "open: " + JSON.stringify((event as CustomEvent).detail));
  });
  root.append(accordion);
}
