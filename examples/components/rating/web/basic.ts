import "@bevelo/web/elements/rating";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML = '<ui-rating label="Rate this recipe" name="stars" value="3" allow-half></ui-rating>';
  const rating = root.querySelector("ui-rating");
  rating?.addEventListener("ui-change", (event) => {
    rating.value = event.detail;
    log(root, "rating: " + String(event.detail));
  });
}
