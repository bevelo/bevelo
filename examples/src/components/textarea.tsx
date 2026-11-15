import { useState } from "react";
import { Textarea } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "textarea",
  title: "Textarea",
  description:
    "A multi-line text field with the input component's contract: an optional label, the aria-invalid and required wiring, an optional counter and clear button, and a height that can follow the content.",
  keyboard: [
    {
      keys: "Enter",
      does: "Calls onEnter with the current value and still inserts the newline; the key is not prevented, because the line break belongs to the user.",
    },
    {
      keys: "Escape",
      does: "Clears the field when clearable is set, the field is not disabled or read-only, and it is not already empty.",
    },
  ],
  notes: [
    "The value is a DOM property, not an attribute. The component writes it in mount and on change and never renders it as a child, which is what keeps the caret where the user left it.",
    "Uncontrolled unless value is passed. A controlled textarea whose host ignores onValueChange snaps back to the prop before the rejected character is painted.",
    "The root is always a wrapper div (data-part=textarea-wrapper) with the control inside it, exactly like input. clearable and showCount then decide whether a child exists, so turning either on after creation adds the clear button or the counter instead of asking for a new root tag.",
    "resize is written to the element's inline style, because a description carries attributes rather than style. The stylesheet cannot override it.",
    "The counter is aria-live=polite and takes data-over when the value is longer than maxLength; typing is capped by the native maxlength attribute, so the over state is reached by a value a host supplies.",
    "invalid only sets aria-invalid and a data attribute. The component does not validate anything: the verdict and the error text belong to the host.",
    "label becomes aria-label on the control and is not rendered. There is no visible label element, so a host that shows one must draw it itself, and a placeholder is not a substitute for it.",
  ],
  examples: [
    {
      id: "textarea-basic",
      title: "Basic",
      description:
        "A labelled textarea. Enter calls onEnter with the value and inserts the newline anyway, so a host can treat Enter as a submit gesture only if it also handles the key itself.",
      render() {
        const [log, setLog] = useState("no Enter yet");
        return (
          <div className="stack">
            <Textarea
              label="Release notes"
              placeholder="What changed?"
              rows={4}
              onEnter={(value) =>
                setLog(value === "" ? "Enter on an empty field" : `Enter with ${value.length} characters`)
              }
            />
            <p data-log>{log}</p>
          </div>
        );
      },
    },
    {
      id: "textarea-count",
      title: "Counter",
      description:
        "showCount adds a polite live region beside the field. With maxLength set the counter reads used / limit, and the value is capped by the native maxlength attribute as the user types.",
      render() {
        return (
          <div className="stack">
            <Textarea
              label="Summary"
              rows={3}
              maxLength={120}
              showCount
              defaultValue="The queue drained twice as fast after the retry window was cut to thirty seconds."
            />
            <p className="muted">
              Delete some text: the count drops. Type past 120 characters: the field refuses the input.
            </p>
          </div>
        );
      },
    },
    {
      id: "textarea-autoresize",
      title: "Auto-resizing",
      description:
        "autoResize fits the height to the content on mount and after every input, so the box grows with the text and shrinks when it is deleted.",
      render() {
        return (
          <div className="stack">
            <Textarea
              label="What changed?"
              placeholder="Start typing; the box follows the text."
              rows={1}
              autoResize
            />
            <p className="muted">
              rows still sets the attribute, but the measured height overwrites it as soon as the
              field is fitted.
            </p>
          </div>
        );
      },
    },
    {
      id: "textarea-clearable",
      title: "Clearable",
      description:
        "clearable adds a clear button once the field has a value; Escape does the same from the keyboard. Both are refused while the field is disabled or read-only.",
      render() {
        const [log, setLog] = useState("nothing cleared yet");
        return (
          <div className="stack">
            <Textarea
              label="Search notes"
              rows={2}
              clearable
              defaultValue="deploy log"
              onClear={() => setLog("cleared by the component; the host was told")}
            />
            <p data-log>{log}</p>
          </div>
        );
      },
    },
    {
      id: "textarea-states",
      title: "Disabled, read-only and invalid",
      description:
        "The three states that stop the textarea behaving like an editor. invalid is only the host's verdict written as aria-invalid; required and describedBy wire the semantics without validating anything.",
      render() {
        return (
          <div className="stack">
            <Textarea label="Disabled" disabled defaultValue="Cannot be edited or focused" />
            <Textarea label="Read-only" readOnly defaultValue="Selectable and copyable, not editable" />
            <div>
              <Textarea
                label="Email"
                id="contact-email"
                required
                invalid
                describedBy="contact-email-hint"
                rows={2}
                defaultValue="not-an-address"
              />
              <p id="contact-email-hint" className="muted">
                Enter a full address, including the domain.
              </p>
            </div>
          </div>
        );
      },
    },
  ],
};
