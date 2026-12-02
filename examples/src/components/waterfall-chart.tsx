import { useState } from "react";
import { WaterfallChart } from "@bevelo/react";
import type { WaterfallSpan } from "@bevelo/core/waterfall-chart";
import type { ComponentDoc } from "../types";

/**
 * One trace, in pre-order: every span knows its depth and the ids of the spans it
 * started. The clock is the data, so nothing here has to move for the chart to be
 * right.
 */
const trace: readonly WaterfallSpan[] = [
  {
    id: "checkout",
    label: "POST /checkout",
    startMs: 0,
    durationMs: 920,
    depth: 1,
    children: ["auth", "cart", "payment", "email"],
  },
  { id: "auth", label: "auth.verify", startMs: 12, durationMs: 64, depth: 2, status: "ok" },
  {
    id: "cart",
    label: "cart.load",
    startMs: 80,
    durationMs: 310,
    depth: 2,
    children: ["cart-db", "prices"],
  },
  { id: "cart-db", label: "db.query carts", startMs: 96, durationMs: 140, depth: 3, status: "ok" },
  { id: "prices", label: "pricing.quote", startMs: 240, durationMs: 136, depth: 3, status: "warning" },
  {
    id: "payment",
    label: "payments.charge",
    startMs: 400,
    durationMs: 470,
    depth: 2,
    status: "error",
  },
  { id: "email", label: "email.enqueue", startMs: 880, durationMs: 30, depth: 2, status: "ok" },
];

export const doc: ComponentDoc = {
  name: "waterfall-chart",
  title: "Waterfall chart",
  description:
    "The spans of one distributed trace on a shared time axis: a row per span, a bar from its start to its end, indented by depth and openable like a tree. Use it to answer where the time went in one request, not to compare unrelated series — the bars are one trace, so the axis is a property of the data.",
  spec: "APG: Listbox selection and Tree keyboard, as a list of rows",
  keyboard: [
    {
      keys: "ArrowDown ArrowUp",
      does: "Moves the tab stop to the next or previous row.",
    },
    {
      keys: "Home End",
      does: "Moves the tab stop to the first or the last row.",
    },
    {
      keys: "ArrowRight",
      does: "Expands a collapsed branch, showing the spans it started.",
    },
    {
      keys: "ArrowLeft",
      does: "Collapses an expanded branch, hiding the spans it started.",
    },
    {
      keys: "Enter",
      does: "Selects the row's span, exactly as a press on the row does.",
    },
  ],
  notes: [
    "The axis is computed from every span, including the ones a collapsed branch hides, so opening and closing a row never rescales the bars that stay on screen.",
    "A collapsed branch's rows are not in the DOM at all; only the parent row and its toggle remain. The toggle is a button with tabindex=-1, because the row is the tab stop.",
    "The axis and the bars are aria-hidden. Each row is a listitem whose accessible name spells out the start and the duration, with the span's status as a word when it is not ok.",
    "The bar's geometry is two custom properties, --waterfall-start and --waterfall-size, read as percentages of the bar column; indentation is --waterfall-level. The component computes no pixels.",
    "selectedId and expanded are controlled when the host passes them; onSelect and onExpandedChange fire on both paths, and the component keeps its own state only while the prop is absent.",
    "children is what hides: a span is hidden when a branch that names it is collapsed. depth only indents, so a span whose children ids are not in the data shows no toggle.",
    "There is no clock and no animation: the data, the selection and the open rows are the whole input, which is what makes a trace render the same twice.",
  ],
  examples: [
    {
      id: "waterfall-chart-trace",
      title: "A trace",
      description:
        "A checkout request with two open branches. Press a row to select it: the dashed mark follows the selected span's start, and the line under the chart says what the host was told.",
      render() {
        const [expanded, setExpanded] = useState<string[]>(["checkout", "cart"]);
        const [selected, setSelected] = useState<string | undefined>("cart");
        const span = trace.find((entry) => entry.id === selected);
        return (
          <div className="stack">
            <WaterfallChart
              spans={trace}
              label="Checkout trace"
              selectedId={selected}
              expanded={expanded}
              onSelect={setSelected}
              onExpandedChange={setExpanded}
            />
            <p data-log>{span === undefined ? "Nothing selected" : "Selected " + span.label}</p>
          </div>
        );
      },
    },
    {
      id: "waterfall-chart-collapsed",
      title: "Collapsed rows",
      description:
        "Every branch starts shut, so one row is all the chart renders and each toggle stays where it was. The two buttons are the host driving the same expansion state the toggles and the arrow keys drive.",
      render() {
        const [expanded, setExpanded] = useState<string[]>([]);
        return (
          <div className="stack">
            <div className="row">
              <button type="button" onClick={() => setExpanded([])}>
                Collapse all
              </button>
              <button type="button" onClick={() => setExpanded(["checkout", "cart"])}>
                Open two levels
              </button>
            </div>
            <WaterfallChart
              spans={trace}
              label="Checkout trace"
              expanded={expanded}
              onExpandedChange={setExpanded}
            />
            <p data-log>open branches: {expanded.length === 0 ? "none" : expanded.join(", ")}</p>
          </div>
        );
      },
    },
    {
      id: "waterfall-chart-empty",
      title: "Empty",
      description:
        "No spans renders one listitem with the empty label and an axis with a single tick, so the chart keeps its shape instead of collapsing to nothing. The host decides whether an empty trace is worth showing.",
      render() {
        return (
          <div className="stack">
            <WaterfallChart spans={[]} label="Trace" emptyLabel="This trace recorded no spans" />
            <p className="muted">
              The row and the axis still render: the empty state is the component's, the message
              beside it is the host's.
            </p>
          </div>
        );
      },
    },
  ],
};
