import { useState } from "react";
import { Button, Resizable } from "@bevelo/react";
import type { ComponentDoc } from "../types";

/** The reported sizes, rounded the way the separator's aria-valuenow is. */
const format = (sizes: number[]): string => sizes.map((size) => size + "%").join(" / ");

export const doc: ComponentDoc = {
  name: "resizable",
  title: "Resizable",
  description:
    "A group of panels divided by separators that can be dragged with a pointer or moved with the arrow keys. Sizes are percentages that always add up to 100: a separator only changes how the two panels around it divide the space they already share.",
  spec: "APG: Window Splitter",
  keyboard: [
    { keys: "Tab", does: "Moves focus to the next separator; every separator is a tab stop while the group is enabled." },
    {
      keys: "ArrowRight / ArrowLeft",
      does: "Horizontal groups: moves the panel before the focused separator by 10% (ArrowDown / ArrowUp in a vertical group).",
    },
    {
      keys: "Shift+ArrowRight / Shift+ArrowLeft",
      does: "The same move in 1% steps, for a fine adjustment (Shift+ArrowDown / Shift+ArrowUp vertically).",
    },
    { keys: "Home", does: "Moves the separator to the smallest size the pair of panels allows." },
    { keys: "End", does: "Moves the separator to the largest size the pair of panels allows." },
  ],
  notes: [
    "Sizes are internal percentages with no value prop: a host reseeds the layout by replacing the panels array, and learns the result from onResize.",
    "onResize fires once per pointer drag, when the drag ends; a drag that returns to where it started reports nothing. A key move reports immediately, once per press.",
    "A separator's aria-valuenow is the size of the panel before it, and its aria-valuemin/aria-valuemax describe that panel alone, not the pair's real range.",
    "disabled refuses pointer and key moves and removes every separator from the tab order, without changing the current sizes.",
    "The host sizes the group: a vertical group needs a height from its container, a horizontal one a width.",
    "Panels render data-panel and data-size, separators data-separator with data-active while dragged; the stylesheet turns those into the look.",
  ],
  examples: [
    {
      id: "resizable-basic",
      title: "Two panels",
      description:
        "Drag the divider, or focus it and use the arrow keys. The reported sizes are shown below, so a pointer drag reports once and a key press reports each time.",
      render() {
        const [log, setLog] = useState("no gesture yet");
        return (
          <div>
            <Resizable
              label="Editor layout"
              panels={[
                { id: "sidebar", defaultSize: 30, min: 15 },
                { id: "main", defaultSize: 70 },
              ]}
              children={["Sidebar", "Editor"]}
              onResize={(sizes) => setLog(format(sizes))}
            />
            <p data-log>{log}</p>
          </div>
        );
      },
    },
    {
      id: "resizable-constraints",
      title: "Panel limits",
      description:
        "Each panel has its own minimum and maximum. A separator stops when either neighbour reaches a limit, and Home/End jump to the edges the pair allows.",
      render() {
        const [log, setLog] = useState("drag or arrow a divider");
        return (
          <div>
            <Resizable
              label="Three panels with limits"
              panels={[
                { id: "nav", defaultSize: 20, min: 12, max: 30 },
                { id: "list", defaultSize: 40, min: 25 },
                { id: "detail", defaultSize: 40, max: 55 },
              ]}
              children={["Navigation", "List", "Detail"]}
              onResize={(sizes) => setLog(format(sizes))}
            />
            <p data-log>{log}</p>
          </div>
        );
      },
    },
    {
      id: "resizable-vertical",
      title: "Vertical group",
      description:
        "direction=vertical stacks the panels and swaps the arrow pair. The container gives the group the height the separator drags need.",
      render() {
        return (
          <div style={{ height: 180 }}>
            <Resizable
              direction="vertical"
              label="Vertical split"
              panels={[
                { id: "top", defaultSize: 40 },
                { id: "bottom", defaultSize: 60 },
              ]}
              children={["Top panel", "Bottom panel"]}
            />
          </div>
        );
      },
    },
    {
      id: "resizable-disabled",
      title: "Disabled",
      description:
        "disabled drops every separator from the tab order and refuses drags and keys; the sizes the group already has are kept.",
      render() {
        return (
          <Resizable
            disabled
            label="Locked layout"
            panels={[
              { id: "a", defaultSize: 50 },
              { id: "b", defaultSize: 50 },
            ]}
            children={["Locked", "Locked"]}
          />
        );
      },
    },
    {
      id: "resizable-reset",
      title: "Replacing the panel list",
      description:
        "The group owns its sizes, so the way to set them from outside is to replace the panels array. A changed defaultSize is a new layout and reseeds the group.",
      render() {
        const [left, setLeft] = useState(30);
        const [log, setLog] = useState("30% / 70%");
        return (
          <div className="stack">
            <div className="row">
              <Button label="30 / 70" onClick={() => setLeft(30)} />
              <Button label="50 / 50" onClick={() => setLeft(50)} />
              <Button label="70 / 30" onClick={() => setLeft(70)} />
            </div>
            <Resizable
              label="Layout from buttons"
              panels={[
                { id: "left", defaultSize: left },
                { id: "right", defaultSize: 100 - left },
              ]}
              children={["Left", "Right"]}
              onResize={(sizes) => setLog(format(sizes))}
            />
            <p data-log>{log}</p>
          </div>
        );
      },
    },
  ],
};
