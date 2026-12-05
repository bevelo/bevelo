import { useState } from "react";
import { Carousel } from "@bevelo/react";
import type { ComponentDoc } from "../types";

const slides = ["Slide one", "Slide two", "Slide three", "Slide four"];

export const doc: ComponentDoc = {
  name: "carousel",
  title: "Carousel",
  description:
    "Slides in a natively scrolling viewport with CSS scroll snap, paged by the previous and next buttons, the indicators, the keyboard, swipes and drags, and an optional rotation timer.",
  spec: "APG: Carousel",
  keyboard: [
    {
      keys: "ArrowRight",
      does: "Moves to the next page on a horizontal carousel; refused at the end unless loop is set.",
    },
    {
      keys: "ArrowLeft",
      does: "Moves to the previous page on a horizontal carousel.",
    },
    {
      keys: "ArrowDown",
      does: "Moves to the next page on a vertical carousel.",
    },
    {
      keys: "ArrowUp",
      does: "Moves to the previous page on a vertical carousel.",
    },
    {
      keys: "Home",
      does: "Jumps to the first page.",
    },
    {
      keys: "End",
      does: "Jumps to the last page.",
    },
  ],
  notes: [
    "page makes the page controlled, from 1; defaultPage is the uncontrolled starting point. onPageChange reports each change with a reason, and details.cancel() keeps the current page.",
    "Positional children are render descriptions, one slide each; composed parts take over the layout instead.",
    "Pages are measured from the slide layout, so slidesPerPage and slide widths decide how many pages there are. The root's pageCount is null until the slides are measured.",
    "Previous and next stay focusable at the ends with aria-disabled. The indicators are a tablist with one tab stop.",
    "defaultPlaying starts rotation every interval milliseconds. Keyboard focus moving in stops it; hover, a hidden tab, scrolling out of view and a finger down pause it. Reduced motion keeps it from starting on its own.",
    "Slides out of view are inert and aria-hidden, so their content leaves the tab order.",
  ],
  examples: [
    {
      id: "carousel-basic",
      title: "Basic",
      description:
        "Four text slides with no loop. The buttons, the indicators and the keyboard all report through onPageChange, and previous is aria-disabled on the first page.",
      render() {
        const [page, setPage] = useState(1);
        return (
          <div className="stack">
            <Carousel label="Example gallery" children={slides} onPageChange={setPage} />
            <p data-log>
              slide {page} of {slides.length}
            </p>
          </div>
        );
      },
    },
    {
      id: "carousel-loop",
      title: "Looping",
      description:
        "loop wraps the buttons and the arrow keys past both ends, so neither button is ever disabled. The log shows the page coming back to the first slide.",
      render() {
        const [page, setPage] = useState(1);
        return (
          <div className="stack">
            <Carousel loop label="Looping gallery" defaultPage={1} children={slides} onPageChange={setPage} />
            <p data-log>slide {page} of {slides.length}</p>
          </div>
        );
      },
    },
    {
      id: "carousel-controlled",
      title: "Controlled page",
      description:
        "page is owned here. The internal buttons still report a change, and once the host writes the next page back the slides scroll; the host buttons do the same from outside.",
      render() {
        const [page, setPage] = useState(2);
        return (
          <div className="stack">
            <div className="row">
              <button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))}>
                Host previous
              </button>
              <button
                type="button"
                onClick={() => setPage((current) => Math.min(slides.length, current + 1))}
              >
                Host next
              </button>
            </div>
            <Carousel label="Controlled gallery" page={page} children={slides} onPageChange={setPage} />
            <p data-log>page: {page}</p>
          </div>
        );
      },
    },
    {
      id: "carousel-vertical",
      title: "Vertical",
      description:
        "orientation vertical stacks the slides and switches the keys to ArrowDown and ArrowUp; the horizontal arrows are ignored. The viewport scrolls on the Y axis.",
      render() {
        const [page, setPage] = useState(1);
        return (
          <div className="stack">
            <Carousel
              orientation="vertical"
              label="Vertical gallery"
              children={slides}
              onPageChange={setPage}
            />
            <p data-log>slide {page} of {slides.length}</p>
          </div>
        );
      },
    },
    {
      id: "carousel-autoplay",
      title: "Autoplay",
      description:
        "defaultPlaying advances the carousel every interval milliseconds. Hover pauses it and keyboard focus moving in stops it. Reduced motion keeps it from starting on its own.",
      render() {
        const [page, setPage] = useState(1);
        return (
          <div className="stack">
            <Carousel
              label="Autoplay gallery"
              defaultPlaying
              interval={2000}
              children={slides}
              onPageChange={setPage}
            />
            <p data-log>slide {page} of {slides.length}</p>
          </div>
        );
      },
    },
  ],
};
