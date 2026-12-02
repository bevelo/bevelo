import "@bevelo/web/elements/file-input";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<bevelo-file-input label="Attachments" name="files" accept="image/*,.pdf" multiple dropzone max-files="3"></bevelo-file-input>';
  const input = root.querySelector("bevelo-file-input");
  input?.addEventListener("bevelo-change", (event) => {
    log(root, event.detail[0].map((file) => file.name).join(", ") || "no files");
  });
  input?.addEventListener("bevelo-reject", (event) => log(root, event.detail.length + " file(s) refused"));
}
