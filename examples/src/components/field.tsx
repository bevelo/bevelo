import { useEffect, useRef, useState } from "react";
import { Field } from "@ui-kit/react";
import type { FieldApi } from "@ui-kit/core";
import type { ComponentDoc } from "../types";

// Field renders its children and hands the host the ids that tie them together.
// A host with an explicit id can write those ids during render; a host using the
// generated ones has to read the api after mount, so the second variant below
// does exactly that.
export const doc: ComponentDoc = {
  name: "field",
  title: "Field",
  description:
    "Layout and description around a control the host supplies: a caption, an optional hint, an optional error, and the ids that connect them. It is deliberately not an input — the control's props (value, type, items) belong to the control, and a field that guessed them would be a second input.",
  notes: [
    "Field does not render a control. It renders children, and the host wires the control's id and aria-describedby — either from an explicit id prop, or from the api's controlId(), labelId() and describedBy().",
    "With an explicit id the ids are predictable: <id>, <id>-label, <id>-hint, <id>-error. Without one the field generates ui-field-N; in a React host a ref is only set after the first render, so a control fed generated ids must be updated in an effect or the host should pass id.",
    "describedBy() names only the messages that are currently rendered, so it is empty, one id, or two. It changes when a hint or error appears, which is why the host re-reads it rather than copying it once.",
    "required adds data-required and an asterisk marked aria-hidden — it does not set required on the control, and invalid only styles the wrapper: the control still needs its own required and aria-invalid.",
    "disabled marks the field and swallows a click on the caption, so the caption cannot activate a disabled control. It does not disable the control either.",
    "Field has no keyboard interaction of its own; the control it wraps owns the keys.",
  ],
  examples: [
    {
      id: "field-basic",
      title: "Caption, hint and required marker",
      description:
        "An explicit id makes the wiring plain: the caption's for and the control's id are the same, and aria-describedby names the hint the field rendered.",
      render() {
        return (
          <Field
            id="account-email"
            label="Email"
            hint="We use it for sign-in only."
            required
            children={[
              {
                tag: "input",
                attrs: {
                  type: "email",
                  id: "account-email",
                  name: "email",
                  autocomplete: "email",
                  required: true,
                  "aria-describedby": "account-email-hint",
                },
              },
            ]}
          />
        );
      },
    },
    {
      id: "field-invalid",
      title: "Error beside a hint",
      description:
        "Both messages are rendered, so describedBy names both, hint first. The control carries aria-invalid and the two ids; the field's own data-invalid is only for styling.",
      render() {
        const [value, setValue] = useState("4242");
        return (
          <Field
            id="card-number"
            label="Card number"
            hint="16 digits, no spaces."
            error={value.length < 16 ? "That is not 16 digits." : ""}
            invalid={value.length < 16}
            children={[
              {
                tag: "input",
                attrs: {
                  id: "card-number",
                  name: "card-number",
                  inputmode: "numeric",
                  autocomplete: "cc-number",
                  "aria-invalid": value.length < 16 ? "true" : undefined,
                  "aria-describedby":
                    value.length < 16 ? "card-number-hint card-number-error" : "card-number-hint",
                },
                on: {
                  input: (event) => {
                    if (event.target instanceof HTMLInputElement) {
                      setValue(event.target.value);
                    }
                  },
                },
              },
            ]}
          />
        );
      },
    },
    {
      id: "field-disabled",
      title: "Disabled",
      description:
        "The field marks itself disabled and stops its caption from activating anything, but the control is still the host's to disable — both are shown together here.",
      render() {
        return (
          <Field
            id="workspace-name"
            label="Workspace name"
            hint="Read-only for the free plan."
            disabled
            children={[
              {
                tag: "input",
                attrs: {
                  id: "workspace-name",
                  value: "acme",
                  readonly: true,
                  disabled: true,
                  "aria-describedby": "workspace-name-hint",
                },
              },
            ]}
          />
        );
      },
    },
    {
      id: "field-generated-ids",
      title: "Ids from the api",
      description:
        "No id prop: the field generates one. The host reads controlId() and describedBy() from the ref in an effect and wires the control with them — the ids the field actually rendered, not a guess.",
      render() {
        const field = useRef<{ api: FieldApi } | null>(null);
        const [ids, setIds] = useState({ control: "", describedBy: "" });
        useEffect(() => {
          const api = field.current?.api;
          if (api) {
            setIds({ control: api.controlId(), describedBy: api.describedBy() });
          }
        }, []);
        return (
          <div className="stack">
            <Field
              ref={field}
              label="Display name"
              hint="Shown on your profile."
              error="Required."
              required
              children={[
                {
                  tag: "input",
                  attrs: {
                    id: ids.control || undefined,
                    "aria-describedby": ids.describedBy || undefined,
                    "aria-invalid": "true",
                  },
                },
              ]}
            />
            <p className="muted" data-log>
              {ids.control
                ? `id="${ids.control}" aria-describedby="${ids.describedBy}"`
                : "waiting for the field to mount"}
            </p>
          </div>
        );
      },
    },
  ],
};
