import "@bevelo/web/elements/error-state";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<ui-error-state title="Could not load the report" description="The server did not answer in time." retry-label="Try again"></ui-error-state>';
  let attempts = 0;
  root.querySelector("ui-error-state")?.addEventListener("ui-retry", () => {
    attempts += 1;
    log(root, "retry " + attempts);
  });
}
