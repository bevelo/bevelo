import { useState } from "react";
import { Button, OtpInput } from "@bevelo/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "otp-input",
  title: "One-time code input",
  description:
    "A one-time code held in one real text field that sits invisible over a row of slots. The browser's own typing, deleting, undo, paste and autofill work on that field, a phone can offer a code from a text message, and a screen reader reads one field. The slots are drawn from the field's value and selection. Completion is reported through onComplete.",
  keyboard: [
    {
      keys: "0–9",
      does: "Types into the slot that's active: after the code, or over the selected character. A character the type refuses is ignored.",
    },
    {
      keys: "A–Z",
      does: "Types a letter when type is alphanumeric; ignored in a numeric code.",
    },
    { keys: "Backspace", does: "Deletes the character before the caret, or the selected one." },
    { keys: "ArrowLeft / ArrowRight", does: "Selects the slot before or after, so typing replaces it. Right to left they swap." },
    { keys: "Home / End", does: "Selects the first slot, or goes to the end of the code." },
    {
      keys: "mod+v",
      does: "Pastes a code, dropping spaces and dashes; text that isn't a code is refused whole.",
    },
    { keys: "mod+z", does: "Undoes the last edit, a paste included." },
  ],
  notes: [
    "Uncontrolled unless value is given; defaultValue sets where an uncontrolled code starts, and a form reset returns there. onChange receives the code and details with the reason (input-change, paste, undo, redo, reset, imperative); details.cancel() keeps the code as it was.",
    "onComplete runs when a change fills every slot, a controller's included.",
    'The field is named by aria-label, a Field\'s label, or label (default "Verification code"). The slots, groups and separators are aria-hidden.',
    "The field carries maxlength, minlength and a pattern, so a partial code fails form validation and required blocks an empty one.",
    "autocomplete=one-time-code is on the field, so a platform's SMS autofill and password managers fill the whole code.",
    "readOnly keeps the field focusable and submitted but refuses edits; disabled takes it out of the tab order and the form.",
  ],
  examples: [
    {
      id: "otp-input-basic",
      title: "Basic",
      description:
        "Six numeric slots. The log shows the partial code as it is typed and the code that was reported as complete.",
      render() {
        const [code, setCode] = useState("");
        const [completed, setCompleted] = useState("nothing completed yet");
        return (
          <div className="stack">
            <OtpInput
              onChange={(next) => {
                setCode(next);
              }}
              onComplete={(complete) => {
                setCompleted(complete);
              }}
            />
            <p data-log>value: {code === "" ? "(empty)" : code}</p>
            <p data-log>completed: {completed}</p>
          </div>
        );
      },
    },
    {
      id: "otp-input-alphanumeric",
      title: "Alphanumeric",
      description:
        "type=alphanumeric accepts letters as well as digits, which is what a backup code printed on paper usually is. A numeric code would refuse the letters instead of storing them.",
      render() {
        const [code, setCode] = useState("");
        return (
          <div className="stack">
            <OtpInput
              type="alphanumeric"
              label="Backup code"
              onChange={(next) => {
                setCode(next);
              }}
            />
            <p data-log>value: {code === "" ? "(empty)" : code}</p>
          </div>
        );
      },
    },
    {
      id: "otp-input-controlled",
      title: "Controlled",
      description:
        "With value the host is the source of truth: the slots draw whatever the host passes, and a host that ignores onChange keeps the old code. The buttons write the value from outside the component.",
      render() {
        const [code, setCode] = useState("");
        return (
          <div className="stack">
            <OtpInput
              value={code}
              label="Verification code"
              onChange={(next) => {
                setCode(next);
              }}
            />
            <div className="row">
              <Button
                label="Fill 123456"
                onClick={() => {
                  setCode("123456");
                }}
              />
              <Button
                label="Clear"
                onClick={() => {
                  setCode("");
                }}
              />
            </div>
            <p data-log>value: {code === "" ? "(empty)" : code}</p>
          </div>
        );
      },
    },
    {
      id: "otp-input-readonly",
      title: "Read only",
      description:
        "readOnly shows a code the user cannot edit — a code already sent, for example — while keeping the field focusable so the value can still be read out with the keyboard.",
      render() {
        return (
          <div className="stack">
            <OtpInput value="482915" readOnly label="Code sent to your phone" />
            <p className="muted">
              Typing, Backspace and paste are refused; the field keeps its tab stop and is
              read-only.
            </p>
          </div>
        );
      },
    },
    {
      id: "otp-input-disabled",
      title: "Disabled with a partial code",
      description:
        "A disabled code keeps the characters it was given but leaves the tab order entirely. A partly filled code is a normal state for a value that arrives from a host.",
      render() {
        return (
          <div className="stack">
            <OtpInput value="48" disabled label="Verification code" />
            <p className="muted">
              The field is disabled; the stylesheet dims the slots through data-disabled.
            </p>
          </div>
        );
      },
    },
  ],
};
