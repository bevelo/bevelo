// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import { Field, FieldLabel } from "@bevelo/react/field"
import { Radio, RadioGroup, RadioIndicator } from "@bevelo/react/radio"
import * as React from "react"
import { createRoot } from "react-dom/client"
import {
  fieldRadiosFixture as f,
  fieldRadiosOptions,
} from "../../../tests/fixtures/field"

function Fixture() {
  const { disabledField } = fieldRadiosOptions()
  const [firstDisabled, setFirstDisabled] = React.useState(false)
  return (
    <div className="fixture">
      <button>Before</button>
      <Field>
        <FieldLabel>{f.label}</FieldLabel>
        <RadioGroup className="form" name={f.name}>
          {f.sizes.map((size, index) => (
            <Field
              key={size.value}
              className="row"
              disabled={index === 0 && disabledField}
            >
              <Radio
                className="radio"
                value={size.value}
                disabled={index === 0 && firstDisabled}
              >
                <RadioIndicator className="radio-indicator" />
              </Radio>
              <FieldLabel>{size.label}</FieldLabel>
            </Field>
          ))}
        </RadioGroup>
      </Field>
      <button>After</button>
      <button onClick={() => setFirstDisabled((disabled) => !disabled)}>
        {f.disableFirst}
      </button>
    </div>
  )
}

function mount(root: HTMLElement) {
  createRoot(root).render(
    <React.StrictMode>
      <Fixture />
    </React.StrictMode>
  )
}

export { Fixture, mount }

// The playground harness metadata for this ported fixture.
export const example = {
  component: "field-radios",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: field-radios",
  source: "source-kit:apps/playground/src/fixtures/field-radios/react.tsx",
};
