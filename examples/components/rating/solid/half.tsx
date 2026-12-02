// The Solid port of components/rating/react/half.tsx (rating-half): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Rating } from "@bevelo/solid";

/** allowHalf: arrows step by half a star and clicks snap to the half grid. */
export function Example() {
  const [value, setValue] = createSignal(2.5);
  return (
    <div class="stack">
      <Rating value={value()} allowHalf label="Quality" onChange={setValue} />
      <p data-log>{value() + " of 5"}</p>
    </div>
  );
}
