import "@bevelo/web/elements/input-group";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<ui-input-group label="Website" addon-start="https://" addon-end=".com" button-label="Check">' +
    '<input type="text" aria-label="Domain" value="example" />' +
    "</ui-input-group>";
  root.querySelector("ui-input-group")?.addEventListener("ui-button-click", () => {
    log(root, "checking " + (root.querySelector("input")?.value ?? ""));
  });
}
