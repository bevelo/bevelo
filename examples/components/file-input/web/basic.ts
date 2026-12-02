import "@bevelo/web/elements/file-input";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<ui-file-input label="Attachments" name="files" accept="image/*,.pdf" multiple dropzone max-files="3"></ui-file-input>';
  const input = root.querySelector("ui-file-input");
  input?.addEventListener("ui-change", (event) => {
    log(root, event.detail[0].map((file) => file.name).join(", ") || "no files");
  });
  input?.addEventListener("ui-reject", (event) => log(root, event.detail.length + " file(s) refused"));
}
