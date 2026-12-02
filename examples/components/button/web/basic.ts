import "@bevelo/web/elements/button";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="stack"><div class="row"><bevelo-button label="Save"></bevelo-button></div><p data-log>nothing pressed yet</p></div>';
  const button = root.querySelector("bevelo-button") as HTMLElement;
  button.addEventListener("bevelo-click", (event) => {
    const detail = (event as CustomEvent).detail as [unknown, { source: string }];
    log(root, "pressed via " + detail[1].source);
  });
}
