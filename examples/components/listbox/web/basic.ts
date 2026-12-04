import "@bevelo/web/elements/listbox";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const listbox = document.createElement("bevelo-listbox");
  listbox.label = "Email me about";
  listbox.multiple = true;
  listbox.indicator = true;
  listbox.options = [
    { value: "comments", label: "Comments" },
    { value: "mentions", label: "Mentions" },
    { value: "reactions", label: "Reactions" },
    { value: "sign-ins", label: "New sign-ins" },
    { value: "billing", label: "Billing" },
  ];
  listbox.defaultValue = ["mentions"];
  listbox.addEventListener("bevelo-change", (event) => {
    const values = Array.isArray(event.detail) ? event.detail : [event.detail];
    log(root, "selected: " + values.join(", "));
  });
  root.append(listbox);
}
