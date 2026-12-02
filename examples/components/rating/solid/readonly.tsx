// The Solid port of components/rating/react/readonly.tsx (rating-readonly): the same
// props and visible behaviour, using @bevelo/solid.
import { Rating } from "@bevelo/solid";

/** readOnly: focusable and announced, but no change can land. */
export function Example() {
  return (
    <div class="stack">
      <Rating value={4} readOnly label="Average rating" />
      <p class="muted">
        The arrow keys are still claimed, so the page does not scroll, but the value does not
        change.
      </p>
    </div>
  );
}
