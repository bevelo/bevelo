import { useState } from "react";
import { Button } from "@ui-next/react";
import type { Example } from "./types";

const pressLog = (set: (value: string) => void) => (event: Event | undefined, details: { source: string }) => {
  set(`pressed via ${details.source}${event ? "" : " (api)"}`);
};

export const buttonExamples: Example[] = [
  {
    id: "button-basic",
    component: "button",
    title: "Basic",
    description:
      "A native button. Pressing it reports how the press happened, so a host can tell a click from a key press.",
    render() {
      const [log, setLog] = useState("nothing pressed yet");
      return (
        <div>
          <Button label="Save" onPress={pressLog(setLog)} />
          <p data-log>{log}</p>
        </div>
      );
    },
  },
  {
    id: "button-disabled",
    component: "button",
    title: "Disabled, still focusable",
    description:
      "disabled uses the native attribute and leaves the tab order; focusableWhenDisabled keeps the button reachable with aria-disabled so it can explain why.",
    render() {
      return (
        <div>
          <Button label="Submit" disabled />
          <Button label="Why not?" disabled focusableWhenDisabled />
        </div>
      );
    },
  },
  {
    id: "button-pending",
    component: "button",
    title: "Pending action",
    description:
      "A promise returned from onPress keeps the button pending: aria-busy, a state your CSS can style, and presses refused until it settles.",
    render() {
      const [value, setValue] = useState(0);
      return (
        <div>
          <Button
            label={`Upload ${value}`}
            onPress={async () => {
              await new Promise((done) => setTimeout(done, 1200));
              setValue((current) => current + 1);
            }}
          />
        </div>
      );
    },
  },
];
