import { useState } from "react";
import { icon } from "@ui-kit/icons";
import { Button } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "button",
  title: "Button",
  description:
    "A button with one activation path, whether it was clicked, pressed from the keyboard or called through the instance api. A promise returned from onPress turns the button pending and refuses further presses until it settles.",
  spec: "APG: Button",
  keyboard: [
    {
      keys: "Enter",
      does: "Activates the button; the native click default is prevented and the press is reported with source keyboard.",
    },
    {
      keys: "Space",
      does: "Activates the button the same way as Enter.",
    },
  ],
  notes: [
    "onPress receives the event and a details object whose source is mouse, keyboard or programmatic. A returned promise makes the button pending: aria-busy, data-state=pending, and presses are refused by the state machine rather than by a guard in the handler.",
    "A rejected promise returns the button to idle. The error is held on the instance api (error), not rendered or announced.",
    "type defaults to button, unlike HTML, so a button inside a form does not submit unless it asks to.",
    "preventDefault on Enter and Space is what stops the native click from firing twice, but it also means type=submit does not submit a form on a key press; a pointer press does.",
    "children wins over label. children is a list of render descriptions, not React nodes: through the React adapter pass strings, or a description object when markup is needed.",
    "disabled uses the native attribute and leaves the tab order. focusableWhenDisabled drops the attribute and uses aria-disabled instead, so the button stays reachable and can explain why.",
  ],
  examples: [
    {
      id: "button-basic",
      title: "Basic",
      description:
        "The log reports how the press arrived, which is what a host needs to tell a pointer click from a key press.",
      render() {
        const [log, setLog] = useState("nothing pressed yet");
        return (
          <div className="stack">
            <div className="row">
              <Button label="Save" onPress={(_event, details) => setLog("pressed via " + details.source)} />
            </div>
            <p data-log>{log}</p>
          </div>
        );
      },
    },
    {
      id: "button-disabled",
      title: "Disabled, still focusable",
      description:
        "The first button leaves the tab order; the second keeps it with aria-disabled so a keyboard user can reach it and hear why it cannot run.",
      render() {
        return (
          <div className="row">
            <Button label="Submit" disabled />
            <Button label="Why not?" disabled focusableWhenDisabled />
          </div>
        );
      },
    },
    {
      id: "button-pending",
      title: "Pending action",
      description:
        "A promise from onPress keeps the button busy for its duration; the log counts the saves, and every press meanwhile is ignored.",
      render() {
        const [saved, setSaved] = useState(0);
        return (
          <div className="stack">
            <div className="row">
              <Button
                label="Save"
                onPress={async () => {
                  await new Promise((resolve) => setTimeout(resolve, 1200));
                  setSaved((count) => count + 1);
                }}
              />
            </div>
            <p data-log>{saved === 0 ? "nothing saved yet" : "saved " + String(saved) + " times"}</p>
          </div>
        );
      },
    },
    {
      id: "button-children",
      title: "Content instead of a label",
      description:
        "children replaces label. Here it is a description object, which is what the React adapter accepts for markup: a React element is not a valid Child.",
      render() {
        return (
          <div className="row">
            <Button
              label="Publish"
              children={[{ tag: "strong", children: ["Publish"] }, " all changes"]}
            />
          </div>
        );
      },
    },
    {
      id: "button-on-click",
      title: "The React event name",
      description:
        "onClick is the React spelling of onPress. The adapter feeds it to the component's own callback, so the handler receives the same event and details object, and the log shows which source the press came from.",
      render() {
        const [log, setLog] = useState("nothing pressed yet");
        return (
          <div className="stack">
            <div className="row">
              <Button label="Save" onClick={(_event, details) => setLog("pressed via " + details.source)} />
            </div>
            <p data-log>{log}</p>
          </div>
        );
      },
    },
    {
      id: "button-icon",
      title: "With an icon",
      description:
        "The icon set is plain data (@ui-kit/icons), which is why any adapter can use it. Inside a kit component the icon is a description child — the icon() call below — because the component owns its DOM; <Icon> from @ui-kit/react renders the same data as a React element, for the plain markup around a component. Without a label an icon is aria-hidden, so the button keeps its own name.",
      render() {
        const [log, setLog] = useState("idle");
        return (
          <div className="row">
            {/* Inside a kit component the icon is description data, which is what the
                component's children are; <Icon> is for plain markup around one. */}
            <Button onClick={() => setLog("downloaded")} children={[icon("download"), " Download"]} />
            <Button onClick={() => setLog("opened")} children={["Open ", icon("external-link")]} />
            <p data-log>last: {log}</p>
          </div>
        );
      },
    },
  ],
};