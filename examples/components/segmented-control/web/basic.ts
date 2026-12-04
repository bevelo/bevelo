import "@bevelo/web/elements/field";
import "@bevelo/web/elements/segmented-control";

export function mount(root: HTMLElement) {
  const field = document.createElement("bevelo-field");
  field.setAttribute("label", "View");
  const control = document.createElement("bevelo-segmented-control");
  control.items = [
    { value: "list", label: "List" },
    { value: "grid", label: "Grid" },
    { value: "board", label: "Board" },
  ];
  control.defaultValue = "list";
  control.setAttribute("indicator", "");
  field.append(control);
  root.append(field);
}
