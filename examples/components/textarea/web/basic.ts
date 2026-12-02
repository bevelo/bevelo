import "@bevelo/web/elements/textarea";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="stack"><ui-textarea label="Release notes" placeholder="What changed?" rows="4"></ui-textarea></div>';
  const textarea = root.querySelector("ui-textarea") as HTMLElement;
  textarea.addEventListener("ui-enter", (event) => {
    const value = (event as CustomEvent).detail as string;
    log(root, value === "" ? "Enter on an empty field" : "Enter with " + value.length + " characters");
  });
}
