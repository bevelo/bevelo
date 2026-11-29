import { useState } from "react";
import { Slider } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

/**
 * The value as state: `value` plus `onChange` makes the slider controlled, so
 * every gesture reports the next value and the host writes it back.
 */
function useReadout(initial: number) {
  const [value, setValue] = useState(initial);
  return { value, onChange: setValue };
}

export const doc: ComponentDoc = {
  name: "slider",
  title: "Slider",
  description:
    "One thumb over a numeric range. It handles pointer drags directly and rounds every value to the step, so a 0.1 step never renders 0.30000000000000004. It is meant for an approximate value; a precise number belongs in a number input.",
  spec: "APG: Slider",
  keyboard: [
    {
      keys: "ArrowRight / ArrowLeft",
      does: "Horizontal: moves one step up or down. Inside dir=rtl the pair swaps.",
    },
    { keys: "ArrowUp / ArrowDown", does: "Vertical orientation: moves one step up or down." },
    { keys: "PageUp / PageDown", does: "Moves ten steps." },
    { keys: "Home / End", does: "Jumps to min or max." },
  ],
  notes: [
    "Controlled when value is passed (onValueChange reports, and a gesture never writes the value the host owns), uncontrolled otherwise: defaultValue seeds it and the instance keeps its own copy.",
    "defaultValue is read once, when the instance is created; use value to drive the slider from host state afterwards.",
    "label becomes aria-label and labelledBy becomes aria-labelledby. One of them is required: role=slider must have an accessible name, and the component cannot invent one.",
    "A pointer press sets the value under the pointer, and a vertical slider reads from the bottom while an RTL horizontal one reads from the right.",
    "disabled removes the tab stop and refuses both pointer and key input.",
    "The state is in attributes (data-value, data-percent, data-orientation) for the stylesheet; the component writes no inline styles.",
  ],
  examples: [
    {
      id: "slider-basic",
      title: "Basic",
      description:
        "Arrows move by one step, PageUp/PageDown by ten, Home/End jump to the ends, and a drag sets the value under the pointer. The host owns the value and writes each reported change back.",
      render() {
        const readout = useReadout(30);
        return (
          <div className="stack">
            <Slider
              label="Volume"
              value={readout.value}
              onChange={readout.onChange}
              step={5}
            />
            <p data-log>value: {readout.value}</p>
          </div>
        );
      },
    },
    {
      id: "slider-step",
      title: "Fractional step",
      description:
        "min 0, max 1 and step 0.1: every value is snapped to one decimal, so dragging between steps settles on 0.4 rather than 0.3999999.",
      render() {
        const readout = useReadout(0.4);
        return (
          <div className="stack">
            <Slider
              label="Completion"
              min={0}
              max={1}
              step={0.1}
              value={readout.value}
              onChange={readout.onChange}
            />
            <p data-log>value: {readout.value.toFixed(1)}</p>
          </div>
        );
      },
    },
    {
      id: "slider-disabled",
      title: "Disabled",
      description:
        "disabled keeps the thumb where it is, leaves the element out of the tab order and ignores pointer and key input.",
      render() {
        return <Slider label="Volume" defaultValue={40} disabled />;
      },
    },
    {
      id: "slider-rtl",
      title: "Right to left",
      description:
        "Inside dir=rtl the horizontal arrows follow the reading direction and a pointer drag counts from the right edge; the value still runs from min at the right to max at the left.",
      render() {
        const readout = useReadout(30);
        return (
          <div dir="rtl" className="stack">
            <Slider
              label="Volume"
              value={readout.value}
              onChange={readout.onChange}
              step={10}
            />
            <p data-log>value: {readout.value}</p>
          </div>
        );
      },
    },
  ],
};
