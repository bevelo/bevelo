import "@bevelo/web/elements/button";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<div class="stack"><div class="row"><ui-button label="Save"></ui-button></div><p data-log>nothing pressed yet</p></div>';
  const button = root.querySelector("ui-button") as HTMLElement;
  button.addEventListener("ui-click", (event) => {
    const detail = (event as CustomEvent).detail as [unknown, { source: string }];
    log(root, "pressed via " + detail[1].source);
  });
}
