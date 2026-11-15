// Controlled state, the React way: the host owns the value.
//
// `checked` without a setter is a lie, so the pair is checked/onCheckedChange.
// The switch reports a request; the host decides, which is what makes a
// preference that fails to save stay visibly unchanged.

import { useState } from "react";
import { Switch } from "@ui-kit/react";

/** A switch the host controls, with the request in a log. */
export function NotificationSwitch() {
  const [enabled, setEnabled] = useState(false);
  const [log, setLog] = useState("no request yet");
  return (
    <div className="stack">
      <div className="row">
        <Switch
          label="Notifications"
          checked={enabled}
          onCheckedChange={(next) => {
            setLog("asked to turn " + (next ? "on" : "off"));
            setEnabled(next);
          }}
        />
      </div>
      <p data-log>{log}</p>
    </div>
  );
}

export const controlledSwitchExample = {
  id: "compat-controlled-switch",
  title: "checked + onCheckedChange",
  description:
    "The host owns checked; the component reports the requested value and renders what the host decided, so a controlled control cannot disagree with its own state.",
  render: () => <NotificationSwitch />,
} as const;
