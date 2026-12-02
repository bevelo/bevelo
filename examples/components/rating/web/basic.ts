import "@bevelo/web/elements/rating";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML = '<bevelo-rating label="Rate this recipe" name="stars" value="3" allow-half></bevelo-rating>';
  const rating = root.querySelector("bevelo-rating");
  rating?.addEventListener("bevelo-change", (event) => {
    rating.value = event.detail;
    log(root, "rating: " + String(event.detail));
  });
}
