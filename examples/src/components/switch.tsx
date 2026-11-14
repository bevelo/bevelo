import { useState } from "react";
import { Switch } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "switch",
  title: "Switch",
  description:
    "A two-state control for a setting that takes effect immediately. It renders as a button with role=switch rather than a styled checkbox, so its state is aria-checked and Space is its activation key.",
  spec: "APG: Switch",
  keyboard: [
    { keys: "Space", does: "Toggles the switch and prevents the page from scrolling." },
    {
      keys: "Enter",
      does: "Does nothing: the APG switch pattern activates on Space only, so the button's native activation on Enter is suppressed.",
    },
  ],
  notes: [
    "Uncontrolled unless checked is passed. With checked, the component renders the host's value and reports the next one through onCheckedChange; it never renders a private copy of a controlled value, so a controlled switch with no handler does not move.",
    "disabled writes aria-disabled and tabindex=-1 instead of the native disabled attribute, so a switch that becomes disabled under the pointer keeps focus but leaves the tab order.",
    "label is rendered inside the button and is therefore its accessible name. There is no aria-label or aria-labelledby prop, so a switch with an empty label has no name to give it.",
    "name and value are written to the button, but the button is type=button and does not take part in form submission, so neither prop has an observable effect in a form today.",
  ],
  examples: [
    {
      id: "switch-basic",
      title: "Basic",
      description:
        "An uncontrolled switch with a label. onCheckedChange reports the state the switch moved to, which is what a host stores when it does not want to control the value.",
      render() {
        const [log, setLog] = useState("nothing toggled yet");
        return (
          <div className="stack">
            <Switch
              label="Wi-Fi"
              defaultChecked
              onCheckedChange={(checked) => setLog(`checked=${checked}`)}
            />
            <p data-log>{log}</p>
          </div>
        );
      },
    },
    {
      id: "switch-controlled",
      title: "Controlled",
      description:
        "With checked passed, the prop is the value: the switch reports the next state and renders whatever the host accepts. The button below sets the same state from outside the switch.",
      render() {
        const [checked, setChecked] = useState(false);
        return (
          <div className="stack">
            <Switch
              label="Send anonymous usage data"
              checked={checked}
              onCheckedChange={setChecked}
            />
            <p data-log>host state: checked={String(checked)}</p>
            <button type="button" onClick={() => setChecked(true)}>
              Turn on from the host
            </button>
          </div>
        );
      },
    },
    {
      id: "switch-disabled",
      title: "Disabled",
      description:
        "Both states of a disabled switch. It keeps its aria-disabled and aria-checked state but leaves the tab order, so Tab never reaches it.",
      render() {
        return (
          <div className="stack">
            <div className="row">
              <Switch label="Off, disabled" disabled />
              <Switch label="On, disabled" defaultChecked disabled />
            </div>
            <p className="muted">
              Press either switch: the press is refused before the state changes.
            </p>
          </div>
        );
      },
    },
    {
      id: "switch-keyboard",
      title: "Space toggles, Enter does not",
      description:
        "The key path a switch owns. Space toggles and reports a change; Enter is prevented, so the native button activation never reaches the click handler.",
      render() {
        const [log, setLog] = useState("nothing toggled yet");
        return (
          <div className="stack">
            <Switch
              label="Night shift"
              onCheckedChange={(checked) => setLog(`changed to ${checked ? "on" : "off"}`)}
            />
            <p data-log>{log}</p>
            <p className="muted">
              Focus it, then press Space: the log changes. Press Enter: nothing is reported.
            </p>
          </div>
        );
      },
    },
  ],
};
