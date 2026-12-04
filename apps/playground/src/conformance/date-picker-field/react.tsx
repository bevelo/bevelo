// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { DatePicker, DatePickerContent, DatePickerHint, DatePickerInput, DatePickerTrigger } from "@bevelo/react/date-picker";
import { Field, FieldDescription, FieldError, FieldLabel } from "@bevelo/react/field";
import * as React from "react";
import { createRoot } from "react-dom/client";
import {
  datePickerFieldFixture as f,
  datePickerFieldOptions,
  datePickerFixture,
} from "../../../../../e2e/conformance/fixtures/date-picker";

function Fixture() {
  const { required, disabled } = datePickerFieldOptions();
  const [submitted, setSubmitted] = React.useState("");
  const [shown, setShown] = React.useState(true);
  return (
    <div className="fixture">
      <button>Before</button>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setSubmitted(JSON.stringify([...new FormData(event.currentTarget)]));
        }}
      >
        <Field className="field" name={datePickerFixture.name} {...(disabled ? { disabled } : {})}>
          <FieldLabel>{f.label}</FieldLabel>
          {shown && (
            <DatePicker className="date-picker" today={datePickerFixture.today} {...(required ? { required } : {})}>
              <DatePickerInput />
              <DatePickerTrigger />
              <DatePickerHint className="date-picker-hint" />
              <DatePickerContent className="date-picker-content" />
            </DatePicker>
          )}
          <FieldDescription>{f.description}</FieldDescription>
          <FieldError className="field-error" />
        </Field>
        <button type="submit">Submit</button>
        <button type="button" onClick={() => setShown(false)}>
          Remove date picker
        </button>
      </form>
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
