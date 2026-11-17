import { Spinner } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "spinner",
  title: "Spinner",
  description:
    "A rotating indicator for work whose duration is unknown. It carries a label so a screen reader hears what is loading, and it can be marked decorative when the surrounding region already says so.",
  notes: [
    "label is the accessible name and defaults to 'Loading'. A spinner inside a button that already says 'Saving' should be decorative, not a second announcement.",
    "decorative removes the label entirely: the element keeps its animation and loses its name. That is the right answer when a parent already names the operation.",
    "The animation stops under prefers-reduced-motion. The element stays in place, so the layout does not jump when motion is reduced.",
    "There is no progress prop: a determinate indicator is Progress, which can say how far along it is. A spinner that reports a percentage is the wrong component.",
  ],
  examples: [
    {
      id: "spinner-sizes",
      title: "Three sizes",
      description:
        "sm beside text, md on its own, lg for a full-surface load. The label is announced once per spinner, so a page showing several names each one.",
      render() {
        return (
          <div className="row">
            <Spinner size="sm" label="Loading comments" />
            <Spinner size="md" label="Loading results" />
            <Spinner size="lg" label="Loading the workspace" />
          </div>
        );
      },
    },
    {
      id: "spinner-decorative",
      title: "Inside a named region",
      description:
        "The region says what is happening, so the spinner repeats nothing. decorative keeps the visual affordance and drops the duplicate name.",
      render() {
        return (
          <div role="status">
            <div className="row">
              <Spinner decorative size="sm" />
              <span>Saving your changes…</span>
            </div>
          </div>
        );
      },
    },
  ],
};
