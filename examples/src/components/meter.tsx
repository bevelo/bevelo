import { Meter } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "meter",
  title: "Meter",
  description:
    "A value over a range, measured against low, high and optimum thresholds. The state (optimal, suboptimal or critical) is computed with the rules the HTML spec gives for <meter>, so a meter in this kit agrees with every other meter on the platform.",
  spec: "HTML: <meter>, ARIA: meter",
  notes: [
    "The thresholds are normalised into the range and ordered: low and high are clamped to min and max, and if a host swaps them the pair is flipped rather than inverted. An omitted threshold defaults to min, max or the middle of the two.",
    "The state is optimal where the optimum value lives, critical in the region opposite it, and suboptimal in between. It reaches CSS as data-state, with the raw numbers as data-value, data-percent, data-min, data-max, data-low, data-high and data-optimum.",
    "valueText becomes aria-valuetext and replaces the number for assistive technology; the number stays in aria-valuenow for tooling. label is the accessible name, not visible text — a meter with no adjacent caption needs it.",
    "The component only describes the value; it has no interaction and no keyboard path.",
  ],
  examples: [
    {
      id: "meter-basic",
      title: "Basic",
      description:
        "One value in the default 0 to 100 range. With no thresholds every value is optimal, and aria-valuenow carries the number.",
      render() {
        return (
          <div className="stack">
            <Meter value={62} label="Disk used" valueText="62 percent" />
            <p className="muted">62 of 100</p>
          </div>
        );
      },
    },
    {
      id: "meter-thresholds",
      title: "Low, high and optimum",
      description:
        "These three meters share min 0, max 100, low 20 and high 80, but put the optimum in the low region, the middle and the high region. The same value therefore reports a different state for each.",
      render() {
        return (
          <div className="stack">
            <Meter value={90} low={20} high={80} optimum={10} label="Response time" valueText="90 ms" />
            <p className="muted">Optimum below low: 90 is in the high region, so critical.</p>
            <Meter value={90} low={20} high={80} optimum={50} label="Stock level" valueText="90 units" />
            <p className="muted">Optimum in the middle: 90 is outside the middle, so critical too.</p>
            <Meter value={90} low={20} high={80} optimum={95} label="Capacity" valueText="90 percent" />
            <p className="muted">Optimum above high: 90 is in the high region, so optimal.</p>
          </div>
        );
      },
    },
    {
      id: "meter-out-of-range",
      title: "Value outside the range",
      description:
        "A value beyond max is clamped before it is announced: aria-valuenow and data-value show the edge, not the raw number the host passed. Swapping low and high is also corrected, not treated as a broken range.",
      render() {
        return (
          <div className="stack">
            <Meter value={150} max={100} label="Over quota" valueText="150 percent requested" />
            <p className="muted">value 150 with max 100 is announced as 100.</p>
            <Meter value={40} low={80} high={20} label="Swapped thresholds" valueText="40" />
            <p className="muted">low 80 and high 20 are ordered to low 20 and high 80.</p>
          </div>
        );
      },
    },
  ],
};