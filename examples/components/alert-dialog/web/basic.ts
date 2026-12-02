import "@bevelo/web/elements/alert-dialog";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<ui-alert-dialog-trigger for="delete-dialog"><button type="button">Delete project</button></ui-alert-dialog-trigger>' +
    '<ui-alert-dialog id="delete-dialog" label="Delete this project?" description="Its files and history are removed for everyone." confirm-label="Delete" cancel-label="Keep it"></ui-alert-dialog>';
  const dialog = root.querySelector("ui-alert-dialog");
  dialog?.addEventListener("ui-confirm", () => log(root, "deleted"));
  dialog?.addEventListener("ui-cancel", () => log(root, "kept"));
}
