import { useState } from "react";
import { Sortable } from "@bevelo/react";
import type { ComponentDoc } from "../types";

interface Row {
  id: string;
  label: string;
}

const initialRows: Row[] = [
  { id: "guide", label: "Write the guide" },
  { id: "tokens", label: "Review the tokens" },
  { id: "motion", label: "Tune the motion" },
  { id: "release", label: "Cut the release" },
];

/** Applies the id order onReorder hands back; the list itself never moves rows. */
const inOrder = (rows: Row[], ids: string[]): Row[] =>
  ids.flatMap((id) => rows.filter((row) => row.id === id));

export const doc: ComponentDoc = {
  name: "sortable",
  title: "Sortable",
  description:
    "A list whose rows reorder by pointer or keyboard, with the gap between rows animated closed. The order is controlled: a drag only shows a prospective order and onReorder tells the host what to render next.",
  keyboard: [
    { keys: "Tab", does: "Focuses the list at its single tab stop; one row is tabbable at a time." },
    {
      keys: "ArrowDown / ArrowUp",
      does: "Moves focus between rows when no drag is running (ArrowRight / ArrowLeft in a horizontal list).",
    },
    { keys: "Space / Enter", does: "Lifts the focused row into a keyboard drag." },
    { keys: "Arrow keys while lifted", does: "Moves the lifted row 20px (Shift makes it 40px)." },
    { keys: "Space / Enter while lifted", does: "Drops the row and calls onReorder with the new id order." },
    { keys: "Escape", does: "Cancels a keyboard or pointer drag and returns the row to its rendered position." },
  ],
  notes: [
    "The list is controlled: props.items is what is rendered. A drag translates rows to show the order it would commit; onReorder is called once per drag with the id list, and a host that ignores it leaves the list unchanged.",
    "Rows are { id, label, ...data }. The default content is the label text; renderItem or the framework's item slot can render controls and markup inside the row.",
    "Gap motion is 180ms and is skipped under prefers-reduced-motion; the lifted row still follows the pointer because that is direct manipulation, not an animation.",
    "One row at a time is tabbable (roving tabindex), and disabled removes that tab stop as well as every drag.",
    "The list is role=list with an optional label; the rows are role=listitem. Nothing describes the keyboard drag to the user, so a host should put the instructions in visible copy.",
    "orientation changes the axis a gap opens on and the arrow pair, and sets data-orientation; laying the rows out along that axis is the stylesheet's job.",
  ],
  examples: [
    {
      id: "sortable-vertical",
      title: "Reorder a list",
      description:
        "Drag a row past its neighbours, or focus it and press Space, arrow to a new position, then Space again. The committed order is reported below.",
      render() {
        const [rows, setRows] = useState(initialRows);
        const [log, setLog] = useState("initial order");
        return (
          <div className="stack">
            <Sortable
              label="Tasks"
              items={rows}
              onReorder={(ids) => {
                setRows((current) => inOrder(current, ids));
                setLog(ids.join(" → "));
              }}
            />
            <p data-log>{log}</p>
          </div>
        );
      },
    },
    {
      id: "sortable-horizontal",
      title: "Horizontal",
      description:
        "orientation=horizontal opens the gap along the x axis and uses Left/Right for both focus and the lifted row.",
      render() {
        const [rows, setRows] = useState(initialRows.slice(0, 3));
        const [log, setLog] = useState("initial order");
        return (
          <div className="stack">
            <Sortable
              label="Steps"
              orientation="horizontal"
              items={rows}
              onReorder={(ids) => {
                setRows((current) => inOrder(current, ids));
                setLog(ids.join(" → "));
              }}
            />
            <p data-log>{log}</p>
          </div>
        );
      },
    },
    {
      id: "sortable-disabled",
      title: "Disabled",
      description:
        "A disabled list has no tab stop and ignores pointer drags; the rows stay in the order the host rendered.",
      render() {
        return <Sortable label="Locked order" items={initialRows} disabled />;
      },
    },
    {
      id: "sortable-distance",
      title: "Longer activation distance",
      description:
        "activationDistance is the pointer travel that turns a press into a drag. At 24px a short press or a click never reorders, which is what a list of links wants.",
      render() {
        const [rows, setRows] = useState(initialRows);
        const [log, setLog] = useState("no drag yet");
        return (
          <div className="stack">
            <Sortable
              label="Links"
              items={rows}
              activationDistance={24}
              onReorder={(ids) => {
                setRows((current) => inOrder(current, ids));
                setLog("dragged: " + ids.join(" → "));
              }}
            />
            <p data-log>{log}</p>
          </div>
        );
      },
    },
    {
      id: "sortable-gap-speed",
      title: "Slower or instant gaps",
      description:
        "gapDurationMs decides how long the other rows take to slide into their new slots, and animateGaps={false} removes the motion entirely — the rows jump. Both keep the order the drop reported.",
      render() {
        const [rows, setRows] = useState(initialRows);
        const [instant, setInstant] = useState(false);
        return (
          <div className="stack">
            <div className="row">
              <button type="button" onClick={() => setInstant((value) => !value)}>
                {instant ? "Animate the gaps" : "Make the gaps instant"}
              </button>
              <span className="muted">
                {instant ? "animateGaps: false" : "gapDurationMs: 400"}
              </span>
            </div>
            <Sortable
              label="Rows with configurable gaps"
              items={rows}
              animateGaps={!instant}
              gapDurationMs={400}
              onReorder={(ids) => setRows((current) => inOrder(current, ids))}
            />
          </div>
        );
      },
    },
  ],
};