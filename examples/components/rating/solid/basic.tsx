// The Solid port of components/rating/react/basic.tsx (rating-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Rating } from "@bevelo/solid";

/** Controlled: the host owns the value, a half star is reported only when allowed. */
export function Example() {
  const [value, setValue] = createSignal(3);
  return (
    <div class="stack">
      <Rating value={value()} label="How was the delivery?" onChange={setValue} />
      <p data-log>{value() + " of 5"}</p>
    </div>
  );
}
