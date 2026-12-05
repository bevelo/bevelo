// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { Field, FieldDescription, FieldLabel } from "@bevelo/react/field";
import {
  NumberInput,
  NumberInputControl,
  NumberInputDecrement,
  NumberInputGroup,
  NumberInputIncrement,
  NumberInputScrubArea,
} from "@bevelo/react/number-input";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { numberInputFixture as f, numberInputOptions, serialize } from "../../../../../e2e/conformance/fixtures/number-input";
import "../forms/styles.css";

function Fixture() {
  const options = numberInputOptions();
  const [action, setAction] = React.useState("");
  const [commits] = React.useState<string[]>([]);
  const [submitted, setSubmitted] = React.useState("");
  const [quantity, setQuantity] = React.useState<number | null>(options.quantity);
  const report = (name: string, value: number | undefined) =>
    setAction(`${name}:${String(value ?? null)}`);
  const shared = {
    disabled: options.disabled,
    readOnly: options.readOnly,
    locale: options.locale,
  };

  return (
    <div className="fixture">
      <button>Before</button>
      <form
        className="form"
        aria-label={f.formLabel}
        onSubmit={(event) => {
          event.preventDefault();
          setSubmitted(serialize(event.currentTarget));
        }}
      >
        <Field>
          <FieldLabel>{f.quantity.label}</FieldLabel>
          <NumberInput
            {...shared}
            name={f.quantity.name}
            min={f.quantity.min}
            max={f.quantity.max}
            {...(options.controlled ? { value: quantity } : { defaultValue: options.quantity ?? undefined })}
            onChange={(value) => {
              report(f.quantity.name, value);
              setQuantity(value ?? null);
            }}
          >
            <NumberInputGroup className="number-input-group">
              <NumberInputDecrement aria-label={f.quantity.decrement}>−</NumberInputDecrement>
              <NumberInputControl className="number-input-control" />
              <NumberInputIncrement aria-label={f.quantity.increment} disabled={options.disabledIncrement}>
                +
              </NumberInputIncrement>
            </NumberInputGroup>
          </NumberInput>
          <FieldDescription>{f.quantity.description}</FieldDescription>
        </Field>

        <Field>
          <FieldLabel>{f.amount.label}</FieldLabel>
          <NumberInput
            {...shared}
            name={f.amount.name}
            defaultValue={f.amount.defaultValue}
            min={options.amountMin}
            step={f.amount.step}
            format={{ style: "currency", currency: f.amount.currency }}
            onChange={(value) => report(f.amount.name, value)}
          >
            <NumberInputScrubArea className="number-input-scrub">{f.amount.scrub}</NumberInputScrubArea>
            <NumberInputGroup className="number-input-group">
              <NumberInputDecrement aria-label={f.amount.decrement}>−</NumberInputDecrement>
              <NumberInputControl className="number-input-control" />
              <NumberInputIncrement aria-label={f.amount.increment}>+</NumberInputIncrement>
            </NumberInputGroup>
          </NumberInput>
        </Field>

        <div className="row">
          <button type="submit">Save</button>
          <button type="reset">Reset</button>
        </div>
      </form>
      <button>After</button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
      <output role="status" aria-label="Committed">
        {commits.join(" ")}
      </output>
      <output role="status" aria-label="Submitted">
        {submitted}
      </output>
    </div>
  );
}

function mount(root: HTMLElement) {
  createRoot(root).render(
    <React.StrictMode>
      <Fixture />
    </React.StrictMode>,
  );
}

export { Fixture, mount };
