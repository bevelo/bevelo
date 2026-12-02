import { useState } from "react";
import { Carousel } from "@bevelo/react";
import type { ComponentDoc } from "../types";

const slides = ["Slide one", "Slide two", "Slide three", "Slide four"];

export const doc: ComponentDoc = {
  name: "carousel",
  title: "Carousel",
  description:
    "Slides on one axis, moved by the arrow buttons, the dots, the keyboard and an optional timer. The focusable region owns the arrow keys while the buttons stay ordinary controls, and the track is translated by @bevelo/motion, which ends the movement immediately when reduced motion is requested.",
  spec: "APG: Carousel",
  keyboard: [
    {
      keys: "ArrowRight",
      does: "Moves to the next slide on a horizontal carousel; refused at the end unless loop is set.",
    },
    {
      keys: "ArrowLeft",
      does: "Moves to the previous slide on a horizontal carousel.",
    },
    {
      keys: "ArrowDown",
      does: "Moves to the next slide on a vertical carousel.",
    },
    {
      keys: "ArrowUp",
      does: "Moves to the previous slide on a vertical carousel.",
    },
    {
      keys: "Home",
      does: "Jumps to the first slide.",
    },
    {
      keys: "End",
      does: "Jumps to the last slide.",
    },
  ],
  notes: [
    "index makes the slide controlled; defaultIndex is the uncontrolled starting point. Out-of-range indexes clamp, and onIndexChange reports accepted changes, not the controlled sync.",
    "Slides are positional render descriptions, not React nodes: children[i] is slide i, and slideCount overrides the number of children.",
    "The region is focusable (tabindex 0) and owns the arrow keys. The previous and next buttons and the dots are ordinary controls in the tab order; the arrow buttons are disabled at the ends when loop is false, rather than silently doing nothing.",
    "autoplay starts only when autoplayMs is above zero and reduced motion is not requested. It stops while anything inside the region has focus or the pointer is over it, and without loop it stops at the last slide.",
    "Pausing for focus and pausing for the pointer are tracked separately, so leaving one of them resumes autoplay even while the other still applies.",
    "There is no visible pause control: a host that autoplays for longer than a glance needs its own.",
    "Inactive slides are aria-hidden but not hidden or inert, so any focusable content a host puts inside them is still in the tab order.",
    "The slide motion is 300ms through an injected scheduler; reducedMotion makes it jump straight to the target. The track transform is inline and the host stylesheet owns height and clipping.",
  ],
  examples: [
    {
      id: "carousel-basic",
      title: "Basic",
      description:
        "Four text slides with no loop. The arrows, the dots and the keyboard all report through onIndexChange, and previous is disabled on the first slide.",
      render() {
        const [index, setIndex] = useState(0);
        return (
          <div className="stack">
            <Carousel label="Example gallery" children={slides} onIndexChange={setIndex} />
            <p data-log>
              slide {index + 1} of {slides.length}
            </p>
          </div>
        );
      },
    },
    {
      id: "carousel-loop",
      title: "Looping",
      description:
        "loop wraps the arrows and the arrow keys past both ends, so neither button is ever disabled. The log shows the index coming back to the first slide.",
      render() {
        const [index, setIndex] = useState(0);
        return (
          <div className="stack">
            <Carousel loop label="Looping gallery" defaultIndex={0} children={slides} onIndexChange={setIndex} />
            <p data-log>slide {index + 1} of {slides.length}</p>
          </div>
        );
      },
    },
    {
      id: "carousel-controlled",
      title: "Controlled index",
      description:
        "index is owned here. The internal arrows still report a change, and once the host writes the next index back the track moves; the host buttons do the same from outside.",
      render() {
        const [index, setIndex] = useState(1);
        return (
          <div className="stack">
            <div className="row">
              <button type="button" onClick={() => setIndex((current) => Math.max(0, current - 1))}>
                Host previous
              </button>
              <button
                type="button"
                onClick={() => setIndex((current) => Math.min(slides.length - 1, current + 1))}
              >
                Host next
              </button>
            </div>
            <Carousel label="Controlled gallery" index={index} children={slides} onIndexChange={setIndex} />
            <p data-log>index: {index}</p>
          </div>
        );
      },
    },
    {
      id: "carousel-vertical",
      title: "Vertical",
      description:
        "orientation vertical stacks the slides and switches the keys to ArrowDown and ArrowUp; the horizontal arrows are ignored. The track translates on the Y axis.",
      render() {
        const [index, setIndex] = useState(0);
        return (
          <div className="stack">
            <Carousel
              orientation="vertical"
              label="Vertical gallery"
              children={slides}
              onIndexChange={setIndex}
            />
            <p data-log>slide {index + 1} of {slides.length}</p>
          </div>
        );
      },
    },
    {
      id: "carousel-autoplay",
      title: "Autoplay",
      description:
        "With autoplayMs set the carousel advances on its own, pauses while it has focus or the pointer is over it, and stops at the last slide because loop is false. Reduced motion turns the timer off entirely.",
      render() {
        const [index, setIndex] = useState(0);
        return (
          <div className="stack">
            <Carousel
              label="Autoplay gallery"
              autoplayMs={2000}
              children={slides}
              onIndexChange={setIndex}
            />
            <p data-log>slide {index + 1} of {slides.length}</p>
          </div>
        );
      },
    },
  ],
};
