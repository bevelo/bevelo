import "@bevelo/web/elements/native-select";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const select = document.createElement("bevelo-native-select");
  select.label = "Country";
  select.placeholder = "Choose a country";
  select.setAttribute("name", "country");
  select.options = [
    { value: "fr", label: "France" },
    { value: "de", label: "Germany" },
    { value: "jp", label: "Japan" },
  ];
  select.addEventListener("bevelo-change", (event) => log(root, "country: " + event.detail));
  root.append(select);
}
