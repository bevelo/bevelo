// The Solid port of components/rating/react/disabled.tsx (rating-disabled): the same
// props and visible behaviour, using @bevelo/solid.
import { Rating } from "@bevelo/solid";

/** disabled: no tab stop, no change; for a rating out of reach, not fixed. */
export function Example() {
  return (
    <div class="stack">
      <Rating value={2} disabled label="Your last rating" />
      <p class="muted">The root carries aria-disabled and data-disabled.</p>
    </div>
  );
}
