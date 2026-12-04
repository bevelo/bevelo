import "@bevelo/web/elements/field";
import "@bevelo/web/elements/radio";

export function mount(root: HTMLElement) {
  const field = document.createElement("bevelo-field");
  field.setAttribute("label", "Shipping speed");
  const radio = document.createElement("bevelo-radio");
  radio.items = [
    { value: "standard", label: "Standard" },
    { value: "express", label: "Express" },
    { value: "overnight", label: "Overnight" },
  ];
  radio.defaultValue = "standard";
  field.append(radio);
  root.append(field);
}
