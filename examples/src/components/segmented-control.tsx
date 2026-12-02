import { useState } from "react";
import { Button, SegmentedControl } from "@bevelo/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "segmented-control",
  title: "Segmented control",
  description:
    "A single choice out of a short row, presented as one control rather than a set of toggles. It is a radio group: exactly one segment is checked, the checked segment holds the tab stop, and moving with the arrows changes the choice, not only the focus.",
  spec: "APG: Radio Group",
  keyboard: [
    { keys: "Tab", does: "Enters the group at the checked segment; the other segments are not tab stops." },
    {
      keys: "ArrowRight / ArrowLeft",
      does: "Moves to the next or previous enabled segment and selects it. Arrowing past the end wraps to the other end. In dir=rtl the pair swaps.",
    },
    { keys: "ArrowDown / ArrowUp", does: "The same movement in a vertical group." },
    { keys: "Home / End", does: "Moves to the first or last enabled segment and selects it." },
    { keys: "Space / Enter", does: "Selects the segment that has focus." },
  ],
  notes: [
    "value makes the selection controlled; with only defaultValue the control keeps its own. Both paths report through onValueChange, and the controlled path never writes back.",
    "The arrows select, not just focus: that is the radio-group contract and the reason this component is not a toggle group.",
    "A disabled item is skipped by pointer and keyboard, and a disabled control has no tab stop at all.",
    "The component writes the roving tabindex on the segment buttons; it owns no ids and renders no hidden inputs, so a form must read the value from onValueChange.",
    "orientation swaps the arrow pair and sets data-orientation. The layout along that orientation is the stylesheet's job.",
  ],
  examples: [
    {
      id: "segmented-control-basic",
      title: "Uncontrolled",
      description:
        "defaultValue starts the control; the arrows and clicks report through onValueChange, which is shown below.",
      render() {
        const [log, setLog] = useState("week");
        return (
          <div className="stack">
            <SegmentedControl
              label="Range"
              defaultValue="week"
              items={[
                { value: "day", label: "Day" },
                { value: "week", label: "Week" },
                { value: "month", label: "Month" },
              ]}
              onValueChange={setLog}
            />
            <p data-log>selected: {log}</p>
          </div>
        );
      },
    },
    {
      id: "segmented-control-controlled",
      title: "Controlled",
      description:
        "The host owns the value and applies what onValueChange reports. A reset button changes it from outside, which the controlled path supports and the uncontrolled one cannot.",
      render() {
        const [value, setValue] = useState("day");
        return (
          <div className="stack">
            <SegmentedControl
              label="Granularity"
              value={value}
              items={[
                { value: "hour", label: "Hour" },
                { value: "day", label: "Day" },
                { value: "week", label: "Week" },
              ]}
              onValueChange={setValue}
            />
            <div className="row">
              <Button label="Reset to day" onPress={() => setValue("day")} />
              <span className="muted">value: {value}</span>
            </div>
          </div>
        );
      },
    },
    {
      id: "segmented-control-disabled",
      title: "Disabled",
      description:
        "A disabled control has no tab stop and ignores the pointer. A single disabled item inside an enabled control is announced but skipped by every movement.",
      render() {
        return (
          <div className="stack">
            <SegmentedControl
              label="Disabled control"
              disabled
              defaultValue="week"
              items={[
                { value: "day", label: "Day" },
                { value: "week", label: "Week" },
                { value: "month", label: "Month" },
              ]}
            />
            <SegmentedControl
              label="Partially available"
              defaultValue="day"
              items={[
                { value: "day", label: "Day" },
                { value: "week", label: "Week (unavailable)", disabled: true },
                { value: "month", label: "Month" },
              ]}
            />
          </div>
        );
      },
    },
    {
      id: "segmented-control-rtl",
      title: "Right to left",
      description:
        "Inside dir=rtl the arrow pair follows the reading direction, so ArrowLeft moves to the next segment. Nothing else about the control changes.",
      render() {
        const [log, setLog] = useState("small");
        return (
          <div dir="rtl" className="stack">
            <SegmentedControl
              label="Size"
              defaultValue="small"
              items={[
                { value: "small", label: "Small" },
                { value: "medium", label: "Medium" },
                { value: "large", label: "Large" },
              ]}
              onValueChange={setLog}
            />
            <p data-log>selected: {log}</p>
          </div>
        );
      },
    },
  ],
};
