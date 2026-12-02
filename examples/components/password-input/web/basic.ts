import "@bevelo/web/elements/password-input";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML = '<bevelo-password-input label="New password" name="password" show-strength></bevelo-password-input>';
  root.querySelector("bevelo-password-input")?.addEventListener("bevelo-change", (event) => {
    log(root, event.detail.length + " characters");
  });
}
