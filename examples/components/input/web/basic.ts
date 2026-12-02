import "@bevelo/web/elements/input";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="stack"><bevelo-input label="Search" type="search" placeholder="Type and press Enter" autocomplete="off"></bevelo-input></div>';
  const input = root.querySelector("bevelo-input") as HTMLElement;
  input.addEventListener("bevelo-change", (event) => {
    const value = (event as CustomEvent).detail as string;
    log(root, value === "" ? "empty" : '"' + value + '"');
  });
  input.addEventListener("bevelo-enter", (event) => {
    log(root, 'submitted "' + ((event as CustomEvent).detail as string) + '"');
  });
}
