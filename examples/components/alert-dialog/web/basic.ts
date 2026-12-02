import "@bevelo/web/elements/alert-dialog";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<bevelo-alert-dialog-trigger for="delete-dialog"><button type="button">Delete project</button></bevelo-alert-dialog-trigger>' +
    '<bevelo-alert-dialog id="delete-dialog" label="Delete this project?" description="Its files and history are removed for everyone." confirm-label="Delete" cancel-label="Keep it"></bevelo-alert-dialog>';
  const dialog = root.querySelector("bevelo-alert-dialog");
  dialog?.addEventListener("bevelo-confirm", () => log(root, "deleted"));
  dialog?.addEventListener("bevelo-cancel", () => log(root, "kept"));
}
