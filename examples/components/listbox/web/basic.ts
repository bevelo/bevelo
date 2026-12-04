import "@bevelo/web/elements/field";
import "@bevelo/web/elements/listbox";

export function mount(root: HTMLElement) {
  const field = document.createElement("bevelo-field");
  field.setAttribute("label", "Email me about");
  field.setAttribute("hint", "Hold Shift to select a range, or Ctrl or ⌘ to add one.");
  const listbox = document.createElement("bevelo-listbox");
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
  field.append(listbox);
  root.append(field);
}
