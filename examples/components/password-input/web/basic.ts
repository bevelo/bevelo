import "@bevelo/web/elements/password-input";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML = '<ui-password-input label="New password" name="password" show-strength></ui-password-input>';
  root.querySelector("ui-password-input")?.addEventListener("ui-change", (event) => {
    log(root, event.detail.length + " characters");
  });
}
