import { useState } from "react";
import { Toggle } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "toggle",
  title: "Toggle",
  description:
    "A button that stays pressed, for a formatting or view mode that applies immediately. It is a native button with aria-pressed, so it needs no key handling of its own.",
  spec: "APG: Button (pressed state)",
  keyboard: [
    {
      keys: "Enter Space",
      does: "Activates the button and so toggles the pressed state. The component adds no key handler: a native button already turns both keys into a click.",
    },
  ],
  notes: [
    "Uncontrolled unless pressed is passed. defaultPressed only matters while the host does not control it; with pressed, the prop is the value and onPressedChange reports the next one.",
    "disabled writes both the native disabled attribute and aria-disabled: the button leaves the tab order and the click is stopped.",
    "label is the accessible name. When a label exists the icon is wrapped in an aria-hidden span, because it is decoration next to the text.",
    "There is no aria-label prop. An icon-only toggle takes its name from the icon's own content, so a text glyph works and an SVG with no text leaves the toggle nameless.",
  ],
  examples: [
    {
      id: "toggle-basic",
      title: "Basic",
      description:
        "An uncontrolled toggle that reports each new state, which is how a host mirrors the pressed state when it does not want to own it.",
      render() {
        const [log, setLog] = useState("never pressed");
        return (
          <div className="stack">
            <Toggle label="Pin to top" onPressedChange={(pressed) => setLog(`pressed=${pressed}`)} />
            <p data-log>{log}</p>
          </div>
        );
      },
    },
    {
      id: "toggle-icon",
      title: "With an icon",
      description:
        "An icon before the label. It is decorative: the label is the accessible name and the icon is wrapped in an aria-hidden span, so a screen reader reads \"Bold\" once.",
      render() {
        return (
          <div className="row">
            <Toggle label="Bold" icon={[{ tag: "span", children: ["B"] }]} />
            <Toggle label="Italic" icon={[{ tag: "span", children: ["I"] }]} />
          </div>
        );
      },
    },
    {
      id: "toggle-icon-only",
      title: "Icon only",
      description:
        "With no label the icon's own text becomes the button's name, so this star reads as a name rather than as decoration. An SVG-only icon would have nothing to read.",
      render() {
        return (
          <Toggle icon={[{ tag: "span", children: ["\u2605"] }]} />
        );
      },
    },
    {
      id: "toggle-controlled",
      title: "Controlled",
      description:
        "The host owns the value: the toggle reports the next state, and the button next to it sets the same state without a press, which the toggle then renders.",
      render() {
        const [pressed, setPressed] = useState(false);
        return (
          <div className="stack">
            <Toggle label="Show outlines" pressed={pressed} onPressedChange={setPressed} />
            <p data-log>host state: pressed={String(pressed)}</p>
            <button type="button" onClick={() => setPressed((current) => !current)}>
              Change it from the host
            </button>
          </div>
        );
      },
    },
    {
      id: "toggle-disabled",
      title: "Disabled",
      description:
        "A disabled toggle that is pressed: it shows the state it holds, but it is out of the tab order and a press changes nothing.",
      render() {
        return (
          <div className="row">
            <Toggle label="Locked on" defaultPressed disabled />
            <Toggle label="Locked off" disabled />
          </div>
        );
      },
    },
  ],
};
