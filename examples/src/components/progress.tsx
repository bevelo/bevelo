import { useState } from "react";
import { Button, Progress } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "progress",
  title: "Progress",
  description:
    "A progress bar for one value over a range, or for work whose size is unknown. Omitting value is how the indeterminate state is asked for, and it is a genuinely different rendering: there is no current value to announce, so none is invented.",
  notes: [
    "Omit value for the indeterminate bar. aria-valuenow, data-value and data-percent are then absent rather than zero, and showValue has nothing to print.",
    "Zero is a value: value={0} renders 0% and aria-valuenow=0, which is why indeterminate cannot be expressed as zero.",
    "Values outside min..max are clamped for both ARIA and styling, and an inverted range (max at or below min) collapses to min instead of producing negative numbers.",
    "The bar has role=progressbar and carries no focus and no keyboard handling; announcing completion is the host's job, typically through a live region next to it.",
    "valueText replaces the printed value as well as the announced one: with showValue on, the text next to the bar is the value text, not the percentage.",
    "Styling reads data-percent and data-indeterminate; there is no variant class.",
  ],
  examples: [
    {
      id: "progress-basic",
      title: "Basic",
      description:
        "A determinate bar with its accessible name provided by label and the value printed beside it by showValue.",
      render() {
        return <Progress value={42} label="Uploading report" showValue />;
      },
    },
    {
      id: "progress-indeterminate",
      title: "Indeterminate",
      description:
        "No value: the bar says work is happening without claiming how much. Note that showValue still prints nothing, because there is no number to print.",
      render() {
        return (
          <div className="stack">
            <Progress label="Waiting for the server" showValue />
            <p className="muted">
              aria-valuenow and the data-value/data-percent hooks are absent, and the element
              carries data-indeterminate.
            </p>
          </div>
        );
      },
    },
    {
      id: "progress-zero",
      title: "Zero is a value",
      description:
        "A bar that starts at 0 and is advanced by the host. Zero renders as its own state — 0% and aria-valuenow=0 — instead of collapsing into the indeterminate one.",
      render() {
        const [value, setValue] = useState(0);
        return (
          <div className="stack">
            <Progress value={value} label="Indexing files" showValue />
            <div className="row">
              <Button
                label="Advance 25"
                onPress={() => {
                  setValue((current) => Math.min(100, current + 25));
                }}
              />
              <Button
                label="Reset"
                onPress={() => {
                  setValue(0);
                }}
              />
            </div>
            <p data-log>value: {value}</p>
          </div>
        );
      },
    },
    {
      id: "progress-range",
      title: "Custom range and value text",
      description:
        "min and max describe the scale, and valueText gives assistive technology a human sentence instead of a percentage. With showValue on, the same sentence is what appears beside the bar.",
      render() {
        return (
          <Progress
            min={0}
            max={10}
            value={7}
            valueText="7 of 10 files copied"
            showValue
            label="Files copied"
          />
        );
      },
    },
    {
      id: "progress-clamped",
      title: "Out-of-range value",
      description:
        "A host that reports 140% of the range gets a full bar: the value is clamped to max for both the announced number and the percentage, so the bar never overflows.",
      render() {
        return (
          <div className="stack">
            <Progress value={140} label="Downloading update" showValue />
            <p className="muted">aria-valuenow is 100 and data-percent is 100.</p>
          </div>
        );
      },
    },
  ],
};
