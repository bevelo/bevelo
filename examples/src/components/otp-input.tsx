import { useState } from "react";
import { Button, OtpInput } from "@bevelo/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "otp-input",
  title: "One-time code input",
  description:
    "A one-time code entered in a row of single-character cells that behave as one control. Typing advances, Backspace walks back through empty cells, a pasted code is spread across the cells, and the whole group is a single tab stop. Completion is reported once per code through onComplete.",
  keyboard: [
    {
      keys: "0–9",
      does: "Writes the digit into the focused cell and moves focus to the next cell; a character the type refuses is blocked before the browser paints it.",
    },
    {
      keys: "A–Z",
      does: "Writes a letter into the focused cell when type is alphanumeric; refused in a numeric code.",
    },
    {
      keys: "Backspace",
      does: "Clears the focused cell, or the cell before it when the focused cell is already empty, and moves focus back one cell.",
    },
    { keys: "Delete", does: "Clears the focused cell and stays on it." },
    { keys: "ArrowLeft", does: "Moves focus one cell to the left." },
    { keys: "ArrowRight", does: "Moves focus one cell to the right." },
    { keys: "Home", does: "Moves focus to the first cell." },
    { keys: "End", does: "Moves focus to the last cell." },
    {
      keys: "mod+v",
      does: "Distributes the pasted characters across the cells from the focused one, dropping separators and anything the type refuses.",
    },
  ],
  notes: [
    "Uncontrolled unless value is given: without it the component keeps its own copy of the code. value is positional — a string or one character per cell — so a short string leaves the trailing cells empty instead of shifting characters left.",
    "onComplete fires once for each complete code. It does not repeat while the same complete code stays on screen, and it fires again after the code becomes incomplete and is completed a second time.",
    'The component owns the naming: label names the group (default "Verification code") and every cell is named "Digit 1 of 6" and so on. Nothing else inside the group is focusable.',
    "length is clamped to 0–32, and a non-finite length falls back to six cells.",
    "State reaches CSS through attributes: data-filled on each cell, and data-length, data-filled-count and data-state=complete|incomplete on the group.",
    "autocomplete=one-time-code is written to the first cell only, so a platform's SMS autofill targets the group rather than every cell.",
    "readOnly keeps the cells focusable and readable but refuses typing, Backspace and paste; disabled removes the cells from the tab order and marks the group aria-disabled.",
  ],
  examples: [
    {
      id: "otp-input-basic",
      title: "Basic",
      description:
        "Six numeric cells. The log shows the partial code as it is typed and the code that was reported as complete.",
      render() {
        const [code, setCode] = useState("");
        const [completed, setCompleted] = useState("nothing completed yet");
        return (
          <div className="stack">
            <OtpInput
              onValueChange={(next) => {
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
              onValueChange={(next) => {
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
        "With value the host is the source of truth: the cells render whatever the host passes, and a host that ignores onValueChange keeps the old code. The buttons write the value from outside the component.",
      render() {
        const [code, setCode] = useState("");
        return (
          <div className="stack">
            <OtpInput
              value={code}
              label="Verification code"
              onValueChange={(next) => {
                setCode(next);
              }}
            />
            <div className="row">
              <Button
                label="Fill 123456"
                onPress={() => {
                  setCode("123456");
                }}
              />
              <Button
                label="Clear"
                onPress={() => {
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
        "readOnly shows a code the user cannot edit — a code already sent, for example — while keeping the cells focusable so the value can still be read out with the keyboard.",
      render() {
        return (
          <div className="stack">
            <OtpInput value="482915" readOnly label="Code sent to your phone" />
            <p className="muted">
              Typing, Backspace and paste are refused; the cells keep their tab stop and carry
              aria-readonly.
            </p>
          </div>
        );
      },
    },
    {
      id: "otp-input-disabled",
      title: "Disabled with a partial code",
      description:
        "A disabled group keeps the cells it was given but leaves the tab order entirely. A partly filled code is a normal state for a value that arrives from a host.",
      render() {
        return (
          <div className="stack">
            <OtpInput value="48" disabled label="Verification code" />
            <p className="muted">
              The group is aria-disabled and every cell has tabindex -1; the stylesheet dims the
              group through data-disabled.
            </p>
          </div>
        );
      },
    },
  ],
};
