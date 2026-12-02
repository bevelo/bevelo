import "@bevelo/web/elements/empty-state";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<bevelo-empty-state title="No projects yet" description="Projects you create or join appear here.">' +
    '<span slot="icon" aria-hidden="true">+</span>' +
    '<button slot="action" type="button">New project</button>' +
    "</bevelo-empty-state>";
  root.querySelector("button")?.addEventListener("click", () => log(root, "create project"));
}
