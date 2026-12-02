import "@bevelo/web/elements/steps";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const steps = document.createElement("bevelo-steps");
  steps.setAttribute("interactive", "");
  steps.label = "Checkout";
  steps.items = [
    { id: "cart", label: "Cart", description: "Review items" },
    { id: "shipping", label: "Shipping", description: "Where it goes" },
    { id: "payment", label: "Payment" },
  ];
  steps.current = "shipping";
  steps.addEventListener("bevelo-select", (event) => {
    steps.current = event.detail;
    log(root, "step " + event.detail);
  });
  root.append(steps);
}
