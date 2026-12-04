// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import {
  DatePicker,
  DatePickerClear,
  DatePickerContent,
  DatePickerHint,
  DatePickerInput,
  DatePickerPreset,
  DatePickerTrigger,
  CalendarGrid,
  CalendarHeading,
  CalendarNext,
  CalendarPrevious,
} from "@bevelo/react/date-picker";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { datePickerAction, datePickerFixture, datePickerOptions } from "../../../../../e2e/conformance/fixtures/date-picker";

function Fixture() {
  const { lang, ...options } = datePickerOptions();
  const [action, setAction] = React.useState("");
  const [submitted, setSubmitted] = React.useState("");
  const f = datePickerFixture;
  const range = options.mode === "range";
  const preset = range ? f.rangePreset : f.preset;
  return (
    <div className="fixture" lang={lang}>
      <button>Before</button>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setSubmitted(JSON.stringify([...new FormData(event.currentTarget)]));
        }}
      >
        <label htmlFor="date-start">{range ? "Stay" : "Due date"}</label>
        <DatePicker
          className="date-picker"
          today={f.today}
          {...(lang ? { locale: lang } : {})}
          {...(range ? { startName: "start", endName: "end" } : { name: f.name })}
          {...(options as object)}
          onChange={(next: unknown, details: { reason: string }) =>
            setAction(datePickerAction("value", next, details.reason))
          }
          onOpenChange={((next: boolean, details: { reason: string }) =>
            setAction(datePickerAction("open", next, details.reason))) as (open: boolean) => void}
        >
          <DatePickerInput id="date-start" {...(range ? { "aria-label": "Start date" } : {})} />
          {range && <DatePickerInput end aria-label="End date" />}
          <DatePickerTrigger />
          <DatePickerClear>Clear</DatePickerClear>
          <DatePickerHint className="date-picker-hint" />
          <DatePickerContent className="date-picker-content">
            <div className="calendar-header">
              <CalendarPrevious className="calendar-step" />
              <CalendarHeading className="calendar-heading" />
              <CalendarNext className="calendar-step" />
            </div>
            <CalendarGrid className="calendar-grid" />
            <DatePickerPreset value={preset.value}>{preset.label}</DatePickerPreset>
          </DatePickerContent>
        </DatePicker>
        <button type="submit">Submit</button>
        <button type="reset">Reset</button>
      </form>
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
