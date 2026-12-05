import { useState } from "react";
import { Rating, RatingItem } from "@bevelo/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "rating",
  title: "Rating",
  description:
    'A rating of one score on a scale, rendered as a row of stars. It is a radio group: one radio per score, so assistive technology reads "3 stars, 3 of 5" and the arrows move between the scores the way native radios do.',
  keyboard: [
    { keys: "ArrowRight", does: "Checks the next score, one step up." },
    { keys: "ArrowDown", does: "Same as ArrowRight." },
    { keys: "ArrowLeft", does: "Checks the previous score, one step down." },
    { keys: "ArrowUp", does: "Same as ArrowLeft." },
    { keys: "Home", does: "Checks the lowest score." },
    { keys: "End", does: "Checks the highest score." },
    {
      keys: "Space",
      does: "Checks the score that has focus, or clears the score when the rating is deselectable and that score is already checked.",
    },
    { keys: "Enter", does: "Submits the form, as a native radio does; it never checks a score." },
  ],
  notes: [
    "The group holds one radio per score: with step 0.5 each star carries two, laid over its halves, so a click on the left half of a star is the half score.",
    "value works as both a starting score and a control channel: the component keeps its own score and adopts a new prop value only when the host changes it. null means unrated.",
    "onChange reports the next score and why — item-press, list-navigation, reset or imperative — and details.cancel() refuses it.",
    "deselectable lets a press on the checked score clear it; without it a score, once given, can only move.",
    'readOnly turns the group into one role="img" named by getValueLabel, with nothing focusable inside, which is what a picture of an average needs. disabled keeps the radios but refuses every change and leaves the tab order.',
    "name renders a hidden native radio per score, so a form submits the score and a form reset returns to defaultValue.",
    "A star's content is the host's: <RatingItem> receives how full it is, 0 to 1, and the kit draws its own glyph when the host gives none.",
  ],
  examples: [
    {
      id: "rating-basic",
      title: "Basic",
      description:
        "A five-star rating held in the host. A click on a star, or an arrow key, reports the score the log prints.",
      render() {
        const [value, setValue] = useState<number | null>(3);
        return (
          <div className="stack">
            <Rating value={value} onChange={setValue} label="How was the delivery?" />
            <p data-log>{(value ?? 0) + " of 5"}</p>
          </div>
        );
      },
    },
    {
      id: "rating-half",
      title: "Half stars",
      description:
        "With step 0.5 every star carries two radios, one over each half, so a click on the left half of a star is the half score and the arrows step by half a star.",
      render() {
        const [value, setValue] = useState<number | null>(2.5);
        return (
          <div className="stack">
            <Rating value={value} step={0.5} onChange={setValue} label="Quality" />
            <p data-log>{(value ?? 0) + " of 5"}</p>
          </div>
        );
      },
    },
    {
      id: "rating-deselectable",
      title: "Clearing the score",
      description:
        "A deselectable rating drops its score when the checked star is pressed again, so a rating given by mistake can be taken back.",
      render() {
        const [value, setValue] = useState<number | null>(4);
        return (
          <div className="stack">
            <Rating value={value} deselectable onChange={setValue} label="Value for money" />
            <p data-log>{value === null ? "unrated" : value + " of 5"}</p>
          </div>
        );
      },
    },
    {
      id: "rating-readonly",
      title: "Read only",
      description:
        "An average, shown and not editable. The group becomes one image named by getValueLabel and holds nothing focusable, because a picture has no controls.",
      render() {
        return (
          <div className="stack">
            <Rating
              value={4.2}
              readOnly
              getValueLabel={(value, max) => "Average rating: " + value + " out of " + max}
            />
            <p className="muted">
              The stars are the picture; the name on the image carries the number.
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
      title: "Ten stars, drawn by the host",
      description:
        "One RatingItem inside a Rating is the star, repeated for every star on the scale. Its content is a function of how full it is, so a host can draw anything.",
      render() {
        const [value, setValue] = useState<number | null>(7);
        return (
          <div className="stack">
            <Rating
              value={value}
              max={10}
              onChange={setValue}
              label="Willingness to recommend"
            >
              <RatingItem>{({ fill }) => <span>{fill > 0 ? "◆" : "◇"}</span>}</RatingItem>
            </Rating>
            <p data-log>{(value ?? 0) + " of 10"}</p>
          </div>
        );
      },
    },
  ],
};
