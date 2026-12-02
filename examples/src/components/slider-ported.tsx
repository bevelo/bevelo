// The reference kit's slider examples, ported as written.
//
// These variants are the reference's `examples/components/slider/react/*.tsx`
// with one change: the import path. Every element, every part and every class is
// the reference's, so the docs page can be compared against it line by line and
// any difference is a difference in the port, not in the example. The deviations
// are listed in `notes` and are the kit's, not the example's.

import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
  SliderValue,
} from "@bevelo/react/slider";
import type { ComponentDoc } from "../types";

/**
 * The reference's `FieldLabel` row, without the field wrapper.
 *
 * Our Field takes a label prop and portals its content, so a slider and its row
 * cannot be Field's children the way the reference nests them; the row stays a
 * plain element and the accessible name is the slider's `label` prop, which is
 * where the kit writes aria-label.
 */
function Row(props: { label: string }) {
  return (
    <div data-slot="row">
      <span data-slot="field-label">{props.label}</span>
      <SliderValue />
    </div>
  );
}

export const doc: ComponentDoc = {
  name: "slider-ported",
  title: "Slider (reference port)",
  description:
    "The reference kit's slider examples, composed out of parts: the control, the track, the indicator, the thumb and the value, placed by the host. This page exists to prove the part API against the reference, so it is the reference's markup rather than a second tutorial.",
  spec: "APG: Slider",
  keyboard: [
    { keys: "ArrowRight / ArrowLeft", does: "Moves one step up or down (the pair swaps in RTL)." },
    { keys: "PageUp / PageDown", does: "Moves ten steps." },
    { keys: "Home / End", does: "Jumps to min or max." },
  ],
  notes: [
    "Ported from the reference's examples/components/slider/react: the markup, the part names and the order are the reference's; only the import path changed.",
    "Deviation: the reference wraps the slider in <Field> and names it with <FieldLabel>. Our Field owns its content slot, so the port keeps a plain row and passes the name as the slider's label prop; the accessible name still lands on role=slider.",
    "Deviation: the reference's step example passes format={{ useGrouping: false }} to SliderValue. Our slider has no format prop, so the port leaves the value in the kit's own rendering.",
    "Composing a slider moves the role=slider element into the host's tree; the part layer points the instance's own measurements (size, direction, focus, pointer capture) at that element, which is what keeps a drag honest.",
  ],
  examples: [
    {
      id: "slider-ported-basic",
      title: "Basic",
      description:
        "The reference's basic example: a row with the value, then a control whose track holds the indicator and the thumb.",
      render() {
        return (
          <Slider label="Volume" defaultValue={75}>
            <Row label="Volume" />
            <SliderControl>
              <SliderTrack>
                <SliderIndicator />
                <SliderThumb />
              </SliderTrack>
            </SliderControl>
          </Slider>
        );
      },
    },
    {
      id: "slider-ported-step",
      title: "Step",
      description:
        "The reference's step example: two sliders with a step and a tick row under each, from 1990 to 2030 by 5 and from 0 to 1 by 0.05.",
      render() {
        return (
          <div data-slot="stack">
            <Slider label="Year" defaultValue={2010} min={1990} max={2030} step={5}>
              <Row label="Year" />
              <SliderControl>
                <SliderTrack>
                  <SliderIndicator />
                  <SliderThumb />
                </SliderTrack>
              </SliderControl>
            </Slider>
            <Slider label="Opacity" defaultValue={0.5} min={0} max={1} step={0.05}>
              <Row label="Opacity" />
              <SliderControl>
                <SliderTrack>
                  <SliderIndicator />
                  <SliderThumb />
                </SliderTrack>
              </SliderControl>
            </Slider>
          </div>
        );
      },
    },
    {
      id: "slider-ported-disabled",
      title: "Disabled",
      description:
        "The reference's disabled example: the control keeps its value and its parts, loses the tab stop and refuses both pointer and key input.",
      render() {
        return (
          <Slider label="Brightness" defaultValue={50} disabled>
            <Row label="Brightness" />
            <SliderControl>
              <SliderTrack>
                <SliderIndicator />
                <SliderThumb />
              </SliderTrack>
            </SliderControl>
          </Slider>
        );
      },
    },
  ],
};
