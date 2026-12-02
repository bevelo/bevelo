import "@bevelo/web/elements/radio";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const radio = document.createElement("bevelo-radio");
  radio.label = "Delivery";
  radio.setAttribute("name", "delivery");
  radio.items = [
    { value: "standard", label: "Standard", description: "3 to 5 days" },
    { value: "express", label: "Express", description: "Next day" },
    { value: "pickup", label: "Pick up in store", disabled: true },
  ];
  radio.defaultValue = "standard";
  radio.addEventListener("bevelo-change", (event) => log(root, "delivery: " + event.detail));
  root.append(radio);
}
