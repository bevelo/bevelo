// Slider composed out of its parts: the control, the track, the indicator, the
// thumb and the value.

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
 * A label row with the current value.
 *
 * Field takes a label prop and portals its content, so a slider and its row
 * cannot be Field's children; the row stays a plain element and the accessible
 * name is the slider's `label` prop, which is where aria-label is written.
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
  title: "Slider (composed parts)",
  description:
    "Slider composed out of parts: the control, the track, the indicator, the thumb and the value, placed by the host.",
  spec: "APG: Slider",
  keyboard: [
    { keys: "ArrowRight / ArrowLeft", does: "Moves one step up or down (the pair swaps in RTL)." },
    { keys: "PageUp / PageDown", does: "Moves ten steps." },
    { keys: "Home / End", does: "Jumps to min or max." },
  ],
  notes: [
    "Field owns its content slot, so these examples keep a plain label row and pass the name as the slider's label prop; the accessible name lands on role=slider.",
    "SliderValue has no format prop; the value renders as the slider formats it.",
    "Composing a slider moves the role=slider element into the host's tree; the part layer points the instance's own measurements (size, direction, focus, pointer capture) at that element, which is what keeps a drag honest.",
  ],
  examples: [
    {
      id: "slider-ported-basic",
      title: "Basic",
      description:
        "A row with the value, then a control whose track holds the indicator and the thumb.",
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
        "Two sliders with a step and a tick row under each, from 1990 to 2030 by 5 and from 0 to 1 by 0.05.",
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
        "The control keeps its value and its parts, loses the tab stop and refuses both pointer and key input.",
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
