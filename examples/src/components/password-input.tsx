import { useState } from "react";
import { Button, PasswordInput } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "password-input",
  title: "Password input",
  description:
    "A password field with a reveal toggle. The field, the toggle and a visually hidden live hint are one control: flipping the toggle changes the input type, the button's label and aria-pressed together, and puts the caret back where the user left it.",
  keyboard: [
    { keys: "Tab", does: "Moves from the field to the reveal toggle, which is a native button." },
    {
      keys: "Enter",
      does: "Activates the reveal toggle through the browser's own button behaviour; the component adds no key handling of its own.",
    },
    { keys: "Space", does: "Same as Enter: the toggle is a native button, so Space presses it." },
  ],
  notes: [
    "value makes the field controlled; left out, the component keeps its own copy, seeded from defaultValue. A controlled host that ignores onValueChange keeps the old text, and the rejected keystroke is undone before it is painted.",
    'The reveal toggle is a separate native button with aria-pressed and an aria-label that switches between "Show password" and "Hide password". Pressing it never takes focus from the field, so typing can continue.',
    "The field is described by a visually hidden aria-live hint that says whether the characters are visible. The component owns that hint's id, and it is unique per instance.",
    "visible is the starting state only: once the component exists the toggle belongs to the user, and a later change to the prop is ignored.",
    "The input autocompletes current-password, so it suits an existing credential; a sign-up form that wants new-password cannot change that through this component.",
    "The wrapper carries data-state=empty|filled, data-revealed and data-disabled for the stylesheet.",
  ],
  examples: [
    {
      id: "password-input-basic",
      title: "Basic",
      description:
        "An uncontrolled field named by its label prop. The log reports how much has been typed without printing the password itself.",
      render() {
        const [length, setLength] = useState(0);
        return (
          <div className="stack">
            <PasswordInput
              onValueChange={(next) => {
                setLength(next.length);
              }}
            />
            <p data-log>{length === 0 ? "empty" : length + " characters typed"}</p>
            <p className="muted">
              The Show/Hide button is part of the component; pressing it keeps the caret in the
              field.
            </p>
          </div>
        );
      },
    },
    {
      id: "password-input-controlled",
      title: "Controlled",
      description:
        "The host owns the value, so writing it from outside changes the field and the reveal state is unaffected. Use this shape when a generator or a strength meter needs to set the text.",
      render() {
        const [value, setValue] = useState("correct horse");
        return (
          <div className="stack">
            <PasswordInput value={value} label="New password" onValueChange={setValue} />
            <div className="row">
              <Button
                label="Suggest one"
                onPress={() => {
                  setValue("battery-staple-19");
                }}
              />
              <Button
                label="Clear"
                onPress={() => {
                  setValue("");
                }}
              />
            </div>
            <p data-log>{value === "" ? "empty" : value.length + " characters held by the host"}</p>
          </div>
        );
      },
    },
    {
      id: "password-input-visible",
      title: "Starts visible",
      description:
        "visible=true swaps the starting state of the toggle: the field renders as text until the user presses Hide. A later host change to the prop is ignored.",
      render() {
        return (
          <div className="stack">
            <PasswordInput defaultValue="trial-code-4821" visible label="Trial password" />
            <p className="muted">
              Only the starting state comes from the prop; after mount the toggle belongs to the
              user.
            </p>
          </div>
        );
      },
    },
    {
      id: "password-input-disabled",
      title: "Disabled",
      description:
        "A disabled field cannot be typed into or revealed: the input is disabled and the toggle is disabled and outside the tab order.",
      render() {
        return (
          <div className="stack">
            <PasswordInput defaultValue="cannot-edit" disabled label="Password" />
            <p className="muted">The wrapper carries data-disabled.</p>
          </div>
        );
      },
    },
  ],
};
