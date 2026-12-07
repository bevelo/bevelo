// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet } from "@bevelo/react/field";
import { Input, InputClear, InputGroup } from "@bevelo/react/input";
import { Textarea } from "@bevelo/react/textarea";
import * as React from "react";
import { createRoot } from "react-dom/client";
import "../forms/styles.css";
import {
  formFixture as f,
  formOptions,
  invalidOf,
  messageOf,
  save,
  serializeData,
  without,
  type FormErrors,
} from "../../../../../e2e/conformance/fixtures/form";

function Fixture() {
  const options = formOptions();
  const [errors, setErrors] = React.useState<FormErrors | undefined>(options.errors);
  const [action, setAction] = React.useState("");
  const [submitted, setSubmitted] = React.useState("");
  const [username, setUsername] = React.useState("");
  const [bio, setBio] = React.useState("");
  const [contactDisabled, setContactDisabled] = React.useState(false);
  const pending = React.useRef(false);

  return (
    <div className="fixture">
      <button>Before</button>
      <form
        className="form"
        aria-label={f.formLabel}
        onSubmit={async (event) => {
          event.preventDefault();
          if (pending.current) {
            return;
          }
          const data = new FormData(event.currentTarget);
          pending.current = true;
          try {
            const result = await save(data, options.action);
            setErrors(result);
            if (!result) {
              setSubmitted(serializeData(data));
            }
          } catch {
            // The fake server failed. The page keeps what it showed.
          } finally {
            pending.current = false;
          }
        }}
        onReset={() => setErrors(undefined)}
      >
        <FieldSet className="form" disabled={options.disabled || undefined}>
          <FieldLegend>{f.profile.legend}</FieldLegend>
          <FieldDescription>{f.profile.description}</FieldDescription>
          <Field
            name={f.username.name}
            invalid={invalidOf(errors, f.username.name)}
            error={messageOf(errors, f.username.name)}
          >
            <FieldLabel className="label">{f.username.label}</FieldLabel>
            <Input
              className="input"
              required
              minLength={3}
              {...(options.controlled && { value: username })}
              onChange={(value, details) => {
                if (options.noDigits && /\d/u.test(value)) {
                  details.cancel();
                  return;
                }
                setAction(`${f.username.name}:${value}:${details.reason}`);
                setUsername(value);
                setErrors((current) => without(current, f.username.name));
              }}
            />
            <FieldDescription>{f.username.description}</FieldDescription>
            <FieldError className="field-error" />
          </Field>
          <Field
            name={f.bio.name}
            invalid={invalidOf(errors, f.bio.name)}
            error={messageOf(errors, f.bio.name)}
          >
            <FieldLabel className="label">{f.bio.label}</FieldLabel>
            <Textarea
              className="textarea"
              autoResize
              submitShortcut={options.submitShortcut}
              {...(options.controlled && { value: bio, onChange: setBio })}
            />
            <FieldDescription>{f.bio.description}</FieldDescription>
            <FieldError className="field-error" />
          </Field>
        </FieldSet>
        <FieldSet className="form" disabled={contactDisabled || undefined}>
          <FieldLegend>{f.contact.legend}</FieldLegend>
          <Field
            name={f.email.name}
            invalid={invalidOf(errors, f.email.name)}
            error={messageOf(errors, f.email.name)}
          >
            <FieldLabel className="label">{f.email.label}</FieldLabel>
            <Input
              className="input"
              type="email"
              defaultValue={f.email.defaultValue}
              onChange={() => setErrors((current) => without(current, f.email.name))}
            />
            <FieldError className="field-error" />
          </Field>
          <Field name={f.website.name}>
            <FieldLabel className="label">{f.website.label}</FieldLabel>
            <InputGroup className="input-group">
              <span>{f.website.prefix}</span>
              <Input
                className="input"
                onChange={(value, details) => setAction(`${f.website.name}:${value}:${details.reason}`)}
              />
              <InputClear aria-label={f.website.clear}>×</InputClear>
            </InputGroup>
          </Field>
        </FieldSet>
        <div className="row">
          <button type="submit">Save</button>
          <button type="reset">Reset</button>
        </div>
      </form>
      <button type="button" onClick={() => setContactDisabled((value) => !value)}>
        Toggle contact
      </button>
      <button>After</button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
      <output role="status" aria-label="Submitted">
        {submitted}
      </output>
    </div>
  );
}

export function mount(root: HTMLElement): void {
  createRoot(root).render(
    <React.StrictMode>
      <Fixture />
    </React.StrictMode>,
  );
}
