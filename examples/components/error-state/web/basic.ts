import "@bevelo/web/elements/error-state";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<bevelo-error-state title="Could not load the report" description="The server did not answer in time." retry-label="Try again"></bevelo-error-state>';
  let attempts = 0;
  root.querySelector("bevelo-error-state")?.addEventListener("bevelo-retry", () => {
    attempts += 1;
    log(root, "retry " + attempts);
  });
}
