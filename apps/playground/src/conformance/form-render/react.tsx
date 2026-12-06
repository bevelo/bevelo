// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { Field, FieldLabel, FieldLegend, FieldSet } from "@bevelo/react/field";
import { Input, InputClear, InputGroup } from "@bevelo/react/input";
import { Textarea } from "@bevelo/react/textarea";
import * as React from "react";
import { createRoot } from "react-dom/client";

// Parts rendered as other elements, and render functions reading state.
function Fixture() {
  const [renders, setRenders] = React.useState(0);
  return (
    <div className="fixture">
      <button>Before</button>
      <FieldSet className="form">
        <FieldLegend render={<div />}>Legend as a div</FieldLegend>
        <Field>
          <FieldLabel>Render function</FieldLabel>
          <Input
            className="input"
            render={(props, state) => {
              const { children, ...rest } = props;
              return (
                <div {...rest} data-state={state.empty ? "empty" : "filled"}>
                  {children}
                </div>
              );
            }}
          />
        </Field>
        <Field>
          <FieldLabel>Class from state</FieldLabel>
          <Textarea autoResize className={(state) => `textarea ${state.empty ? "is-empty" : "is-filled"}`} />
        </Field>
        <InputGroup className="input-group">
          <Input className="input" label="Search" />
          <InputClear render={<span role="button" tabIndex={0} />} aria-label="Clear search">
            ×
          </InputClear>
        </InputGroup>
      </FieldSet>
      <button type="button" onClick={() => setRenders((count) => count + 1)}>
        Render again ({renders})
      </button>
      <button>After</button>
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

export { mount };
