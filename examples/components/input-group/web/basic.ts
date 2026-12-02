import "@bevelo/web/elements/input-group";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<bevelo-input-group label="Website" addon-start="https://" addon-end=".com" button-label="Check">' +
    '<input type="text" aria-label="Domain" value="example" />' +
    "</bevelo-input-group>";
  root.querySelector("bevelo-input-group")?.addEventListener("bevelo-button-click", () => {
    log(root, "checking " + (root.querySelector("input")?.value ?? ""));
  });
}
