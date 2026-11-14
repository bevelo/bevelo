import { useState } from "react";
import { ToggleGroup } from "@ui-kit/react";
import type { ToggleGroupItem } from "@ui-kit/core";
import type { ComponentDoc } from "../types";

const formatting: readonly ToggleGroupItem[] = [
  { value: "bold", label: "Bold" },
  { value: "italic", label: "Italic" },
  { value: "underline", label: "Underline" },
];

const alignment: readonly ToggleGroupItem[] = [
  { value: "left", label: "Left" },
  { value: "center", label: "Centre", disabled: true },
  { value: "right", label: "Right" },
];

export const doc: ComponentDoc = {
  name: "toggle-group",
  title: "Toggle group",
  description:
    "A row of toggle buttons that are each pressed or not, with one tab stop for the group and one list of pressed values. Use it for a formatting bar or any set of independent on/off buttons; for a one-of-many choice that is announced as a choice, use Radio or the segmented control instead.",
  spec: "APG: Toggle button (aria-pressed) grouped in a toolbar",
  keyboard: [
    {
      keys: "Enter",
      does: "Toggles the focused button.",
    },
    {
      keys: "Space",
      does: "Toggles the focused button; the press is prevented so the button does not also fire its own click and toggle twice.",
    },
    {
      keys: "ArrowRight",
      does: "Horizontal group: moves focus to the next enabled button without changing any value; clamps at the end and reverses under RTL.",
    },
    {
      keys: "ArrowLeft",
      does: "Horizontal group: moves focus to the previous enabled button without changing any value; reverses under RTL.",
    },
    {
      keys: "ArrowDown",
      does: "Vertical group: moves focus to the next enabled button.",
    },
    {
      keys: "ArrowUp",
      does: "Vertical group: moves focus to the previous enabled button.",
    },
    { keys: "Home", does: "Moves focus to the first enabled button." },
    { keys: "End", does: "Moves focus to the last enabled button." },
  ],
  notes: [
    "Every button carries aria-pressed, never aria-checked: this is not a radio group. In single mode pressing the pressed button again releases it, so \"nothing pressed\" is a real state.",
    "The value is a list in both modes. Single mode normalises it to at most one entry, so a host that passes two values sees only the first pressed.",
    "Arrows move focus only; they never change a value. Movement clamps at the ends rather than wrapping.",
    "One button carries tabindex=0: the one the user last moved to while it is still reachable, otherwise a pressed one, otherwise the first enabled one.",
    "disabled removes the tab stop entirely (every button is aria-disabled); an individually disabled item is skipped by the arrows and cannot be pressed.",
    "label becomes the group's accessible name. Each button's label is both its visible text and its accessible name, so there is no icon-only button here — use Toolbar when a button needs an icon in front of a name.",
    "Passing value makes the group controlled; onValueChange reports the next list and the host owns what follows. The instance API also exposes values() and toggle(value).",
  ],
  examples: [
    {
      id: "toggle-group-basic",
      title: "Single",
      description:
        "At most one button is pressed. Pressing the pressed button again releases it, which is the difference between this and a radio group.",
      render() {
        const [log, setLog] = useState("bold pressed");
        return (
          <div className="stack">
            <ToggleGroup
              label="Text formatting"
              items={formatting}
              defaultValue={["bold"]}
              onValueChange={(values) =>
                setLog(values.length === 0 ? "nothing pressed" : values.join(" + ") + " pressed")
              }
            />
            <p className="muted" data-log>
              {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "toggle-group-multiple",
      title: "Multiple",
      description:
        "type=\"multiple\" keeps a set, so every button is independent and the reported value list grows and shrinks.",
      render() {
        const [log, setLog] = useState("bold + underline pressed");
        return (
          <div className="stack">
            <ToggleGroup
              label="Text style"
              type="multiple"
              items={formatting}
              defaultValue={["bold", "underline"]}
              onValueChange={(values) =>
                setLog(values.length === 0 ? "nothing pressed" : values.join(" + ") + " pressed")
              }
            />
            <p className="muted" data-log>
              {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "toggle-group-disabled",
      title: "Disabled group and disabled button",
      description:
        "The first group is disabled as a whole and has no tab stop at all. In the second group only the middle button is disabled: the arrows skip it and it cannot be pressed.",
      render() {
        return (
          <div className="stack">
            <ToggleGroup
              label="Disabled group"
              items={formatting}
              defaultValue={["italic"]}
              disabled
            />
            <ToggleGroup label="One disabled button" items={alignment} defaultValue={["left"]} />
            <p className="muted">
              Tab skips the first group. In the second, ArrowRight moves from Left to Right.
            </p>
          </div>
        );
      },
    },
    {
      id: "toggle-group-controlled",
      title: "Controlled",
      description:
        "value puts the host in charge: the group reports the next list and renders whatever comes back, so a host button can clear it from outside.",
      render() {
        const [pressed, setPressed] = useState<string[]>(["italic"]);
        return (
          <div className="stack">
            <ToggleGroup
              label="Controlled formatting"
              items={formatting}
              value={pressed}
              onValueChange={setPressed}
            />
            <div className="row">
              <button type="button" onClick={() => setPressed([])}>
                Clear from the host
              </button>
              <p className="muted" data-log>
                {pressed.length === 0 ? "nothing pressed" : pressed.join(" + ")}
              </p>
            </div>
          </div>
        );
      },
    },
    {
      id: "toggle-group-vertical-rtl",
      title: "Vertical and right to left",
      description:
        "orientation changes which arrow pair moves, and a horizontal group inside dir=rtl follows the reading direction, so ArrowLeft moves forward.",
      render() {
        return (
          <div className="row">
            <ToggleGroup
              label="Vertical formatting"
              orientation="vertical"
              items={formatting}
              defaultValue={["bold"]}
            />
            <div dir="rtl">
              <ToggleGroup
                label="Formatting, right to left"
                items={formatting}
                defaultValue={["underline"]}
              />
            </div>
          </div>
        );
      },
    },
  ],
};
