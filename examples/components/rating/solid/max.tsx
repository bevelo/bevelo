// The Solid port of components/rating/react/max.tsx (rating-max): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Rating } from "@bevelo/solid";

/** max=10: End jumps to the tenth star; digit keys stop at nine. */
export function Example() {
  const [value, setValue] = createSignal(7);
  return (
    <div class="stack">
      <Rating
        value={value()}
        max={10}
        label="Willingness to recommend"
        onChange={setValue}
      />
      <p data-log>{value() + " of 10"}</p>
    </div>
  );
}
