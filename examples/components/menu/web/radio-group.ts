import "@bevelo/web/elements/menu";
import { UiMenuElement } from "@bevelo/web/elements/menu";
import type { MenuItem } from "@bevelo/core";
import { log } from "../../../mount/web-log";

const POSITIONS = ["Top", "Bottom", "Right"];
const DENSITIES = ["Compact", "Comfortable"];

const radios = (options: readonly string[], current: string): MenuItem[] =>
  options.map((option) => ({
    id: option.toLowerCase(),
    label: option,
    kind: "radio",
    checked: option.toLowerCase() === current,
  }));

export function mount(root: HTMLElement) {
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.textContent = "Panel";
  const menu = new UiMenuElement();
  menu.label = "Panel";
  menu.anchor = () => trigger;
  let position = "bottom";
  let density = "comfortable";
  const render = (): void => {
    menu.items = [
      { id: "position", label: "Position", kind: "group", children: radios(POSITIONS, position) },
      { id: "separator", label: "", kind: "separator" },
      { id: "density", label: "Density", kind: "group", children: radios(DENSITIES, density) },
    ];
  };
  render();
  trigger.addEventListener("click", () => menu.api.toggle());
  menu.addEventListener("bevelo-change", (event) => {
    const value = (event as CustomEvent<string>).detail;
    if (POSITIONS.some((option) => option.toLowerCase() === value)) {
      position = value;
      log(root, `Panel at the ${value}`);
    } else {
      density = value;
      log(root, `${value} density`);
    }
    render();
  });
  root.append(trigger, menu);
}
