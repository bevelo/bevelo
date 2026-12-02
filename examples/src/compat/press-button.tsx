// The reference idiom for a press, on ui-kit: the DOM name is canonical.
//
// A host written against the reference kit reaches for `onClick` and reads the
// second argument to tell a pointer press from a key press. On ui-kit the
// schema name is still `onPress`; the React adapter maps `onClick` onto it, so
// this file is the same code a reference-style host already wrote.

import { useState } from "react";
import { Button } from "@bevelo/react";
import type { PressDetails } from "@bevelo/core";

/** A button that reports how the last press arrived. */
export function PressButton() {
  const [log, setLog] = useState("nothing pressed yet");
  return (
    <div className="stack">
      <div className="row">
        <Button
          label="Save"
          onClick={(event: Event | undefined, details: PressDetails) => {
            setLog("pressed with " + (event?.type ?? "no event") + " from " + details.source);
          }}
        />
      </div>
      <p data-log>{log}</p>
    </div>
  );
}

export const pressButtonExample = {
  id: "compat-press-button",
  title: "onClick is a press",
  description:
    "onClick receives the DOM event and the kit's details object, so a host can tell mouse, keyboard and programmatic presses apart without a second prop.",
  render: () => <PressButton />,
} as const;
