import { useState } from "react";
import { Button, ButtonGroup } from "@bevelo/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "button-group",
  title: "Button group",
  description:
    "Several buttons as one labelled unit. ButtonGroup is ARIA and CSS, not behaviour: it renders one role=group element with a name the host must supply, and leaves focus order and activation to the buttons inside. Use it for a toolbar-like cluster of related actions, not for a set of on/off buttons.",
  notes: [
    "label is required by the type and has no fallback. An unnamed role=group is announced as a bare \"group\", which tells a screen reader user nothing about what the buttons do together, so an empty label is omitted rather than invented.",
    "The group does not manage focus. Tab reaches every button in DOM order and the arrow keys stay the host's business; a roving group with one tab stop is ToggleGroup (selection moves with focus) or Toolbar.",
    "orientation writes aria-orientation, which also tells a stylesheet to lay the group out as a column. A vertical group's buttons keep the same DOM order, so reading order and visual order stay the same.",
    "attached defaults to true and writes data-attached so the buttons share their facing edges. attached={false} drops the attribute entirely instead of writing \"false\", because the stylesheet keys on presence.",
    "data-* attributes pass through to the group element: attributes are the stylesheet's API, there is no class vocabulary beyond the host's own className.",
    "The children are the host's own buttons or links, not an items array. Nothing is selected or toggled by the group itself; a pressed state belongs to the button (Toggle) or to ToggleGroup.",
  ],
  examples: [
    {
      id: "button-group-horizontal",
      title: "Horizontal",
      description:
        "Three related actions in one attached row. The group is one named unit for assistive technology, while each button keeps its own tab stop and reports its own press.",
      render() {
        const [log, setLog] = useState("nothing pressed yet");
        return (
          <div className="stack">
            <div className="row">
              <ButtonGroup label="Document actions">
                <Button label="Save draft" onClick={() => setLog("saved a draft")} />
                <Button label="Preview" onClick={() => setLog("previewed")} />
                <Button label="Publish" onClick={() => setLog("published")} />
              </ButtonGroup>
            </div>
            <p data-log className="muted">
              {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "button-group-vertical",
      title: "Vertical",
      description:
        "orientation=\"vertical\" is announced on the group and lays the same buttons out as a column. Use it where a horizontal row would push the page wider than the space available.",
      render() {
        const [log, setLog] = useState("zoom unchanged");
        return (
          <div className="stack">
            <div className="row">
              <ButtonGroup label="Zoom" orientation="vertical">
                <Button label="Zoom in" onClick={() => setLog("zoomed in")} />
                <Button label="Zoom out" onClick={() => setLog("zoomed out")} />
                <Button label="Reset zoom" onClick={() => setLog("zoom reset")} />
              </ButtonGroup>
            </div>
            <p data-log className="muted">
              {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "button-group-spaced",
      title: "Spaced",
      description:
        "attached={false} gives every button its own edges again. The group still has one name and one orientation, but the stylesheet can draw a gap between the buttons.",
      render() {
        const [log, setLog] = useState("no page change yet");
        return (
          <div className="stack">
            <div className="row">
              <ButtonGroup label="Page actions" attached={false}>
                <Button label="Previous" onClick={() => setLog("previous page")} />
                <Button label="Next" onClick={() => setLog("next page")} />
                <Button label="Last" onClick={() => setLog("last page")} />
              </ButtonGroup>
            </div>
            <p data-log className="muted">
              {log}
            </p>
          </div>
        );
      },
    },
    {
      id: "button-group-formatting",
      title: "Formatting bar",
      description:
        "A formatting bar: each button carries an icon before its visible label, and the icon is aria-hidden so the name is read once. The group names the whole bar; the buttons still stay independent.",
      render() {
        const [log, setLog] = useState("no command chosen yet");
        return (
          <div className="stack">
            <div className="row">
              <ButtonGroup label="Text formatting">
                <Button
                  label="Bold"
                  onClick={() => setLog("bold")}
                  children={[
                    { tag: "span", attrs: { "aria-hidden": "true" }, children: ["B"] },
                    " Bold",
                  ]}
                />
                <Button
                  label="Italic"
                  onClick={() => setLog("italic")}
                  children={[
                    { tag: "span", attrs: { "aria-hidden": "true" }, children: ["I"] },
                    " Italic",
                  ]}
                />
                <Button
                  label="Underline"
                  onClick={() => setLog("underline")}
                  children={[
                    { tag: "span", attrs: { "aria-hidden": "true" }, children: ["U"] },
                    " Underline",
                  ]}
                />
              </ButtonGroup>
            </div>
            <p data-log className="muted">
              {log}
            </p>
          </div>
        );
      },
    },
  ],
};
