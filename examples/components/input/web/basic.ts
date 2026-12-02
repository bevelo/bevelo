import "@bevelo/web/elements/input";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="stack"><ui-input label="Search" type="search" placeholder="Type and press Enter" autocomplete="off"></ui-input></div>';
  const input = root.querySelector("ui-input") as HTMLElement;
  input.addEventListener("ui-change", (event) => {
    const value = (event as CustomEvent).detail as string;
    log(root, value === "" ? "empty" : '"' + value + '"');
  });
  input.addEventListener("ui-enter", (event) => {
    log(root, 'submitted "' + ((event as CustomEvent).detail as string) + '"');
  });
}
