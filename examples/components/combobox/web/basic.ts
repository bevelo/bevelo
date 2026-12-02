import "@bevelo/web/elements/combobox";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const combobox = document.createElement("bevelo-combobox");
  combobox.label = "Framework";
  combobox.showLabel = true;
  combobox.clearable = true;
  combobox.setAttribute("name", "framework");
  combobox.defaultValue = "solid";
  combobox.options = [
    { value: "react", label: "React" },
    { value: "solid", label: "Solid" },
    { value: "svelte", label: "Svelte" },
    { value: "vue", label: "Vue", disabled: true },
  ];
  combobox.addEventListener("bevelo-change", (event) => {
    const [value] = event.detail;
    log(root, "value: " + (value ?? "cleared"));
  });
  root.append(combobox);
}
