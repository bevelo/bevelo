import "@bevelo/web/elements/alert";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<bevelo-alert variant="warning" title="Storage almost full" description="You have used 92% of your plan." dismissible>' +
    '<span slot="leading" aria-hidden="true">!</span>' +
    "Old exports are removed after 30 days." +
    "</bevelo-alert>";
  const alert = root.querySelector("bevelo-alert");
  alert?.addEventListener("bevelo-dismiss", () => {
    alert.remove();
    log(root, "dismissed");
  });
}
