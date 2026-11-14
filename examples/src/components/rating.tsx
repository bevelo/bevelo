import { useState } from "react";
import { Rating } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "rating",
  title: "Rating",
  description:
    'A rating of one number on a scale, rendered as a row of stars. It is a slider rather than five buttons, so assistive technology reads "3 of 5" and the whole row is one tab stop; the stars are the pointer surface.',
  keyboard: [
    {
      keys: "ArrowRight",
      does: "Raises the value by one star, or by half a star when allowHalf is on.",
    },
    { keys: "ArrowUp", does: "Same as ArrowRight." },
    {
      keys: "ArrowLeft",
      does: "Lowers the value by one star, or by half a star when allowHalf is on.",
    },
    { keys: "ArrowDown", does: "Same as ArrowLeft." },
    {
      keys: "Home",
      does: "Jumps to 0, which clears the rating: the minimum is unrated, not one star.",
    },
    { keys: "End", does: "Jumps to the maximum, so with max 10 it reaches the tenth star." },
    {
      keys: "1–9",
      does: "Sets the value to that star count, clamped to max; the tenth star has no digit key.",
    },
    {
      keys: "Enter",
      does: "Activates the star that has focus — the one a pointer clicked — or the star of the current value when the slider itself is focused.",
    },
    { keys: "Space", does: "Same as Enter." },
  ],
  notes: [
    "value works as both a starting value and a control channel: the component keeps its own value and adopts a new prop value only when the host changes it. One prop therefore serves both a one-off initial rating and a fully controlled one.",
    'The whole widget is one role=slider with aria-valuetext such as "3 of 5"; it is not five buttons, and the stars carry tabindex -1 so the row stays a single tab stop.',
    "allowHalf moves the step, the rounding and the click target together: a click on the left half of a star gives the half value, and values snap to the half-star grid.",
    "readOnly refuses every change but still claims the arrow keys so the page does not scroll under the widget, and it keeps the tab stop. disabled refuses changes and leaves the tab order entirely.",
    "In the readOnly rendering the stars become aria-hidden spans: the slider already announces the value, so the stars are only its picture.",
    "0 means unrated, and Home reaches it; the component clamps to 0..max and ignores non-finite values.",
  ],
  examples: [
    {
      id: "rating-basic",
      title: "Basic",
      description:
        "A five-star rating held in the host. Arrows, the number keys and a click on a star all report the settled value, which the log prints.",
      render() {
        const [value, setValue] = useState(3);
        return (
          <div className="stack">
            <Rating value={value} onValueChange={setValue} label="How was the delivery?" />
            <p data-log>{value + " of 5"}</p>
          </div>
        );
      },
    },
    {
      id: "rating-half",
      title: "Half stars",
      description:
        "With allowHalf the arrows step by half a star and a click on the left half of a star gives the half value. The value is what decides the picture, so 2.5 renders two full stars and one half.",
      render() {
        const [value, setValue] = useState(2.5);
        return (
          <div className="stack">
            <Rating value={value} allowHalf onValueChange={setValue} label="Quality" />
            <p data-log>{value + " of 5"}</p>
          </div>
        );
      },
    },
    {
      id: "rating-readonly",
      title: "Read only",
      description:
        "A rating shown but not editable — an average, say. It stays in the tab order and announces its value, and the stars drop out of the accessibility tree because the slider already says the number.",
      render() {
        return (
          <div className="stack">
            <Rating value={4} readOnly label="Average rating" />
            <p className="muted">
              The arrow keys are still claimed, so the page does not scroll, but the value does not
              change.
            </p>
          </div>
        );
      },
    },
    {
      id: "rating-disabled",
      title: "Disabled",
      description:
        "A disabled rating refuses changes and leaves the tab order, which is the visible difference from readOnly. Use it when the rating is not merely fixed but out of reach.",
      render() {
        return (
          <div className="stack">
            <Rating value={2} disabled label="Your last rating" />
            <p className="muted">The root carries aria-disabled and data-disabled.</p>
          </div>
        );
      },
    },
    {
      id: "rating-max",
      title: "Ten stars",
      description:
        "max sets the scale, not only the number of stars: End jumps to 10 and the value is snapped into 0..10. The 1 to 9 shortcuts can only reach the first nine, so the last star is reached with End or the arrows.",
      render() {
        const [value, setValue] = useState(7);
        return (
          <div className="stack">
            <Rating
              value={value}
              max={10}
              onValueChange={setValue}
              label="Willingness to recommend"
            />
            <p data-log>{value + " of 10"}</p>
          </div>
        );
      },
    },
  ],
};
