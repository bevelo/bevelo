// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { createDateInputController, DateInput, type DateInputChangeDetails } from "@bevelo/react/date-input";
import { Field, FieldError, FieldLabel } from "@bevelo/react/field";
import { TimeInput, type TimeInputChangeDetails } from "@bevelo/react/time-input";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { dateInputAction, dateInputFixture, dateInputOptions } from "../../../../../e2e/conformance/fixtures/date-input";

const controller = createDateInputController();

// TimeInput reports a `{ hour, minute }` object unless it was given a string.
const timeText = (value: { hour: number; minute: number } | string | null | undefined): string | null =>
  value === null || value === undefined || typeof value === "string"
    ? (value ?? null)
    : `${String(value.hour).padStart(2, "0")}:${String(value.minute).padStart(2, "0")}`;

function Fixture() {
  const [action, setAction] = React.useState("");
  const [submitted, setSubmitted] = React.useState("");
  const { date, time, cancel, ...shared } = dateInputOptions();
  const f = dateInputFixture;
  return (
    <div className="fixture">
      <button>Before</button>
      <form
        aria-label={f.form.label}
        onSubmit={(event) => {
          event.preventDefault();
          setSubmitted(JSON.stringify([...new FormData(event.currentTarget)]));
        }}
      >
        <Field className="field" name={f.date.name}>
          <FieldLabel>{f.date.label}</FieldLabel>
          <DateInput
            className="date-input"
            name={f.date.name}
            controller={controller}
            {...(date as object)}
            {...shared}
            onChange={(value: string | null, details: DateInputChangeDetails) => {
              if (cancel && value === cancel) {
                return details.cancel();
              }
              setAction(dateInputAction.change("date", value, details.reason));
            }}
          />
          <FieldError className="field-error" />
        </Field>
        <Field className="field" name={f.time.name}>
          <FieldLabel>{f.time.label}</FieldLabel>
          <TimeInput
            className="date-input"
            name={f.time.name}
            {...(time as object)}
            {...shared}
            onChange={(value: { hour: number; minute: number } | string | null | undefined, details: TimeInputChangeDetails) =>
              setAction(dateInputAction.change("time", timeText(value), details.reason))
            }
          />
        </Field>
        <button type="submit">{f.form.submit}</button>
        <button type="reset">{f.form.reset}</button>
      </form>
      <button onClick={() => controller.setValue(f.filled)}>Set date</button>
      <button onClick={() => controller.clear()}>Clear date</button>
      <button>After</button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
      <output aria-label="Submitted">{submitted}</output>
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
