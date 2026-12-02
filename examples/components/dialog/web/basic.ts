import "@bevelo/web/elements/dialog";
import { UiDialogElement } from "@bevelo/web/elements/dialog";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const dialog = new UiDialogElement();
  dialog.label = "Settings";
  dialog.description = "These changes apply to this document only.";
  dialog.innerHTML =
    '<div class="stack"><p>Theme, notifications and storage live here.</p><button type="button" id="dialog-close">Close</button></div>';
  const close = dialog.querySelector<HTMLButtonElement>("#dialog-close");
  close?.addEventListener("click", () => dialog.api.close());
  dialog.addEventListener("bevelo-open-change", (event) => {
    const [open, reason] = (event as CustomEvent).detail as [boolean, string];
    log(root, "onOpenChange(" + open + ', "' + reason + '")');
  });
  const openButton = document.createElement("button");
  openButton.type = "button";
  openButton.textContent = "Open settings";
  openButton.addEventListener("click", () => dialog.api.open());
  root.append(openButton, dialog);
}
