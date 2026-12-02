import "@bevelo/web/elements/loader";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const loader = document.createElement("bevelo-loader");
  loader.label = "Fetching invoices";
  loader.delay = 200;
  loader.minDuration = 500;
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Load for one second";
  button.addEventListener("click", () => {
    loader.loading = true;
    setTimeout(() => {
      loader.loading = false;
    }, 1000);
  });
  loader.addEventListener("bevelo-visible-change", (event) => {
    log(root, event.detail ? "loader shown" : "loader hidden");
  });
  root.append(button, loader);
}
