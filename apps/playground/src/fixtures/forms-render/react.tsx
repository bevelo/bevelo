// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import { Checkbox, CheckboxIndicator } from "@bevelo/react/checkbox"
import { Field, FieldControl, FieldLabel } from "@bevelo/react/field"
import { Radio, RadioGroup } from "@bevelo/react/radio"
import { Switch, SwitchThumb } from "@bevelo/react/switch"
import * as React from "react"
import { createRoot } from "react-dom/client"

function Fixture() {
  const [action, setAction] = React.useState("")
  const [nickname, setNickname] = React.useState("")
  return (
    <div className="fixture">
      <button>Before</button>
      <form
        className="form"
        aria-label="Rendering"
        onSubmit={(event) => event.preventDefault()}
      >
        <label>
          <Checkbox
            className="checkbox"
            render={<span />}
            onChange={(checked) => setAction(`span:${checked}`)}
          >
            <CheckboxIndicator className="checkbox-indicator" />
          </Checkbox>
          Rendered as a span
        </label>
        <Checkbox
          aria-label="Render function"
          render={(props, state) => (
            <button {...props}>{state.checked ? "On" : "Off"}</button>
          )}
        />
        <Checkbox
          aria-label="Class from state"
          className={(state) =>
            `checkbox ${state.checked ? "is-checked" : "is-unchecked"}`
          }
        />
        <label>
          <Switch className="switch" defaultChecked>
            <SwitchThumb
              render={(props, state) => (
                <span {...props}>{state.checked ? "I" : "O"}</span>
              )}
            />
          </Switch>
          Labelled thumb
        </label>
        <RadioGroup
          aria-label="Size"
          defaultValue="small"
          onChange={(value) => setAction(`size:${value}`)}
        >
          {["small", "large"].map((value) => (
            <label key={value}>
              <Radio className="radio" value={value} render={<span />} />
              {value === "small" ? "Small" : "Large"}
            </label>
          ))}
        </RadioGroup>
        <Field>
          <FieldLabel>Nickname</FieldLabel>
          <FieldControl
            value={nickname}
            onChange={(event) => setNickname(event.currentTarget.value)}
          />
        </Field>
      </form>
      <button>After</button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
    </div>
  )
}

function mount(root: HTMLElement) {
  createRoot(root).render(<Fixture />)
}

export { mount }

// The playground harness metadata for this ported fixture.
export const example = {
  component: "forms-render",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: forms-render",
  source: "source-kit:apps/playground/src/fixtures/forms-render/react.tsx",
};
