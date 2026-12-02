import { useState } from "react";
import { Toolbar } from "@bevelo/react";
import type { ToolbarItem } from "@bevelo/core";
import type { ComponentDoc } from "../types";

const clipboard: readonly ToolbarItem[] = [
  { value: "cut", label: "Cut" },
  { value: "copy", label: "Copy" },
  { value: "paste", label: "Paste" },
  { value: "paste-special", label: "Paste special", disabled: true },
  { value: "clear", label: "Clear" },
];

const history: readonly ToolbarItem[] = [
  { value: "undo", label: "Undo" },
  { value: "redo", label: "Redo", disabled: true },
];

const iconItems: readonly ToolbarItem[] = [
  {
    value: "undo",
    label: "Undo",
    icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["\u21b6"] }],
  },
  {
    value: "redo",
    label: "Redo",
    icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["\u21b7"] }],
  },
  {
    value: "zoom-in",
    label: "Zoom in",
    icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["+"] }],
  },
  {
    value: "zoom-out",
    label: "Zoom out",
    icon: [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["-"] }],
  },
];

export const doc: ComponentDoc = {
  name: "toolbar",
  title: "Toolbar",
  description:
    "One labelled row of action buttons with a single tab stop, driven by the shared roving-focus engine. Nothing is selected or toggled, so the component owns no state: it reports the activated item and the host decides what the command does.",
  spec: "APG: Toolbar",
  keyboard: [
    {
      keys: "ArrowRight",
      does: "Horizontal toolbar: moves to the next enabled button, clamping at the end; reverses under RTL.",
    },
    {
      keys: "ArrowLeft",
      does: "Horizontal toolbar: moves to the previous enabled button, clamping at the start; reverses under RTL.",
    },
    { keys: "ArrowDown", does: "Vertical toolbar: moves to the next enabled button." },
    { keys: "ArrowUp", does: "Vertical toolbar: moves to the previous enabled button." },
    { keys: "Home", does: "Moves to the first enabled button." },
    { keys: "End", does: "Moves to the last enabled button." },
    {
      keys: "Enter",
      does: "Activates the focused button, reported through onAction.",
    },
    { keys: "Space", does: "Activates the focused button." },
  ],
  notes: [
    "A toolbar is a roving group, not a list of tabs: nothing is selected and the component has no machine of its own.",
    "The view never renders tabindex. The roving engine owns the single tab stop, and a second writer would undo it on the next render.",
    "disabled removes the engine entirely: the whole toolbar leaves the tab order and handles no arrows. Disabling every item would leave a tab stop that goes nowhere, which is why the group switch exists.",
    "An item's disabled is a native disabled attribute plus aria-disabled, and the arrows skip it.",
    "label defaults to \"Toolbar\". Pass a real name, because the toolbar landmark is announced by it.",
    "icon is description content rendered before the label, not a string or HTML. The label is always the accessible name, so an icon-only button still needs its label text.",
    "There are no separator, menu or toggle items: this is a flat row of buttons. Use TriggerMenu for a menu button and ToggleGroup for buttons that stay pressed.",
    "The instance API exposes focusItem(value) for host-driven shortcuts.",
    "Enter and Space are handled by the toolbar itself and prevented, so the contract is the same in a browser, in jsdom and for a host driving the API.",
  ],
  examples: [
    {
      id: "toolbar-basic",
      title: "Basic",
      description:
        "One tab stop, arrows move, Enter or a click activates. The disabled item is skipped by the keyboard and cannot be activated.",
      render() {
        const [log, setLog] = useState("nothing activated");
        return (
          <div className="stack">
            <Toolbar label="Clipboard" items={clipboard} onAction={setLog} />
            <p className="muted" data-log>
              last action: {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "toolbar-vertical",
      title: "Vertical",
      description:
        "orientation=\"vertical\" swaps the arrow pair to Up and Down. The look is the host's: the shipped stylesheet sets display: flex without a vertical rule, so these buttons still flow horizontally here.",
      render() {
        const [log, setLog] = useState("nothing activated");
        return (
          <div className="stack">
            <Toolbar
              label="History"
              orientation="vertical"
              items={history}
              onAction={setLog}
            />
            <p className="muted" data-log>
              last action: {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "toolbar-disabled",
      title: "Disabled",
      description:
        "Disabling the group is not a look: the roving engine is removed, so there is no tab stop, no arrows and no report when a button is pressed.",
      render() {
        const [log, setLog] = useState("nothing activated");
        return (
          <div className="stack">
            <Toolbar label="Clipboard" items={clipboard} disabled onAction={setLog} />
            <p className="muted" data-log>
              last action: {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "toolbar-icons",
      title: "Icons",
      description:
        "icon takes description children, so an icon is rendered by the same tree the rest of the component uses; it is hidden from assistive technology because the label already names the button.",
      render() {
        const [log, setLog] = useState("nothing activated");
        return (
          <div className="stack">
            <Toolbar label="Zoom and history" items={iconItems} onAction={setLog} />
            <p className="muted" data-log>
              last action: {log}
            </p>
          </div>
        );
      },
    },
  ],
};
