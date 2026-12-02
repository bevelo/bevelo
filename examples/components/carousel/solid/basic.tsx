// The Solid port of components/carousel/react/basic.tsx (carousel-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Carousel } from "@bevelo/solid";
import type { Child } from "@bevelo/core";

const slides: Child[] = ["Slide one", "Slide two", "Slide three", "Slide four"];

/** Uncontrolled: the arrows, keys and dots move it, every move is reported. */
export function Example() {
  const [index, setIndex] = createSignal(0);
  return (
    <div class="stack">
      <Carousel label="Example gallery" children={slides} onChange={setIndex} />
      <p data-log>
        slide {index() + 1} of {slides.length}
      </p>
    </div>
  );
}
