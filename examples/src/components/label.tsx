import { Input, Label } from "@bevelo/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "label",
  title: "Label",
  description:
    "The words beside a control, plus the required marker and the one behaviour a label needs beyond what the browser gives: a click must not reach a disabled control. Field renders the same label, so the association and the marker are written once.",
  spec: "HTML: <label>",
  notes: [
    "The label is associated through for, which must be the control's id. The component owns no id and does not generate one.",
    "The required marker is added here as an aria-hidden asterisk, so the accessible name is the words and not \"Name star\". Marking the control required is still the control's prop (Input's required, for example).",
    "When disabled is set the label still renders but cancels its own click, so pressing the words cannot activate a control that should not respond. The label does not set aria-disabled; the control does.",
    "The state reaches CSS as data-required and data-disabled on the label element; there is no visual styling in the kit.",
  ],
  examples: [
    {
      id: "label-basic",
      title: "Associated with an input",
      description:
        "for names the input's id, so clicking the words focuses the field and a screen reader reads the words as its name.",
      render() {
        return (
          <div className="stack">
            <Label label="Email address" for="label-basic-email" />
            <Input id="label-basic-email" type="email" placeholder="you@example.com" />
          </div>
        );
      },
    },
    {
      id: "label-required",
      title: "Required",
      description:
        "required adds a marker after the words. The marker is hidden from assistive technology and does not become part of the accessible name.",
      render() {
        return (
          <div className="stack">
            <Label label="Full name" for="label-required-name" required />
            <Input id="label-required-name" required autocomplete="name" />
            <p className="muted">The marker is visual only; the control carries required.</p>
          </div>
        );
      },
    },
    {
      id: "label-disabled",
      title: "Beside a disabled control",
      description:
        "A label for a disabled control is rendered in the disabled state and swallows its own click, so pressing the words does not try to reach the control.",
      render() {
        return (
          <div className="stack">
            <Label label="Account number" for="label-disabled-account" disabled />
            <Input id="label-disabled-account" defaultValue="GB29 NWBK 6016 1331" disabled />
          </div>
        );
      },
    },
  ],
};
