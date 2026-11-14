import { useState } from "react";
import { Waterfall } from "@ui-kit/react";
import type { Child } from "@ui-kit/core";
import type { WaterfallItem } from "@ui-kit/core/waterfall";
import type { ComponentDoc } from "../types";

/**
 * The host's card. Waterfall owns an item's position and height; the content is a
 * description child, so this style string is host content rather than the look of
 * a component state.
 */
function card(label: string): Child {
  return {
    tag: "div",
    attrs: {
      style: [
        "height: 100%",
        "box-sizing: border-box",
        "padding: 10px",
        "border: 1px solid var(--ui-border)",
        "border-radius: var(--ui-radius)",
        "background: var(--ui-surface)",
      ].join("; "),
    },
    children: [label],
  };
}

const notes: readonly WaterfallItem[] = [
  { id: "welcome", height: 96 },
  { id: "release", height: 140 },
  { id: "design", height: 72 },
  { id: "api", height: 112 },
  { id: "keyboard", height: 160 },
  { id: "testing", height: 84 },
];
const noteCards: readonly Child[] = notes.map((item) => card(item.id));

const archive: readonly WaterfallItem[] = Array.from({ length: 12 }, (_, index) => ({
  id: "note-" + String(index + 1),
  height: 110,
}));
const archiveCards: readonly Child[] = archive.map((item) => card(item.id));

const samples: readonly WaterfallItem[] = [
  { id: "one", height: 60 },
  { id: "two", height: 78 },
  { id: "three", height: 44 },
];
const sampleCards: readonly Child[] = samples.map((item) => card(item.id));

export const doc: ComponentDoc = {
  name: "waterfall",
  title: "Waterfall",
  description:
    "A masonry grid: each item drops into whichever column is currently shortest, so a tall card does not leave a hole under a short one. Placement is a pure function of the items you pass and their heights, and the component renders the result absolutely over a spacer that carries the content height.",
  notes: [
    "children is positional: children[i] is the content of items[i]. Reordering items without reordering children moves the wrong card, and there is no render prop or key mapping.",
    "An item's height is a prop, not something read from the DOM. That is what keeps placement a pure function, and it means a host must know each card's height before it can use this component.",
    "Columns are equal percentage shares of the container width, so the layout follows a resize without measurement. gap is the vertical space between stacked items only; the horizontal gutter is the card's own padding.",
    "The root is a scroll container, but it has no height prop: give it a constrained height with layout (the visible-set example uses a fixed-height grid parent) or it simply grows to its content and never scrolls.",
    "onVisibleChange fires only on the root's own scroll, coalesced through the scheduler, and only when the visible set changed. Nothing is reported at mount, so a host starts with no answer rather than an initial one.",
    "columns is floored and clamped to at least one (columns={0} renders one column), and a non-finite or negative height becomes 0 and still drops into the shortest column.",
    "scheduler is read once at setup; keep it stable for the instance's life.",
    "Nothing is virtualised: every item is rendered, deliberately, so the layout stays inspectable and the visible-set callback has real placements to report.",
    "Items are plain divs with role=listitem and are not focusable, so the cards have to carry their own links and buttons.",
    "Like virtual-list, the list has children that are not listitems: the spacer that carries the content height and, on an empty grid, nothing at all sit beside the items under role=list.",

  ],
  examples: [
    {
      id: "waterfall-basic",
      title: "Basic",
      description:
        "Six cards of different heights in two columns. Each lands in the shortest column at the time it is placed, so the columns stay roughly level.",
      render() {
        return (
          <Waterfall label="Notes" items={notes} columns={2} gap={8} children={noteCards} />
        );
      },
    },
    {
      id: "waterfall-visible",
      title: "Reported visible items",
      description:
        "A fixed-height grid parent gives the component a viewport of its own, so its scroller scrolls. Scroll the cards and onVisibleChange reports the ids currently intersecting the viewport.",
      render() {
        const [visible, setVisible] = useState("nothing reported yet");
        return (
          <div className="stack">
            {/* The component has no height prop, so the host constrains it with
                layout: one 1fr row in a 200px grid gives the root a 200px box to
                scroll inside. */}
            <div style={{ display: "grid", gridTemplateRows: "minmax(0, 1fr)", height: 200 }}>
              <Waterfall
                label="Archive"
                items={archive}
                columns={2}
                gap={8}
                children={archiveCards}
                onVisibleChange={(ids) =>
                  setVisible(ids.length === 0 ? "nothing visible" : ids.join(", "))
                }
              />
            </div>
            <p className="muted" data-log>
              visible: {visible}
            </p>
          </div>
        );
      },
    },
    {
      id: "waterfall-columns",
      title: "Column count edge cases",
      description:
        "columns={0} is normalised to one column, and four columns with three items leaves the last column empty: the count is a layout instruction, not a promise about the data.",
      render() {
        return (
          <div className="stack">
            <p className="muted">columns={"{0}"}, three items</p>
            <Waterfall label="One column" items={samples} columns={0} gap={8} children={sampleCards} />
            <p className="muted">columns={"{4}"}, the same three items</p>
            <Waterfall label="Four columns" items={samples} columns={4} gap={8} children={sampleCards} />
          </div>
        );
      },
    },
    {
      id: "waterfall-gap",
      title: "Gap",
      description:
        "gap is vertical only: it is the space between two cards stacked in the same column, while the horizontal gutter stays the card's own padding.",
      render() {
        return (
          <div className="stack">
            <p className="muted">gap={"{0}"}</p>
            <Waterfall label="Tight" items={samples} columns={2} gap={0} children={sampleCards} />
            <p className="muted">gap={"{24}"}</p>
            <Waterfall label="Loose" items={samples} columns={2} gap={24} children={sampleCards} />
          </div>
        );
      },
    },
  ],
};
