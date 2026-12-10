// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteLabel,
  AutocompleteList,
  AutocompleteTrigger,
} from "@bevelo/react/autocomplete"
import * as React from "react"
import { createRoot } from "react-dom/client"
import { autocompleteFixture as f } from "../../../tests/fixtures/autocomplete"

// Parts rendered as other elements, with render functions and class names of state.
function Fixture() {
  return (
    <div className="fixture">
      <button>Before</button>
      <Autocomplete name={f.name}>
        <AutocompleteLabel className="label">{f.label}</AutocompleteLabel>
        <AutocompleteInput
          className={(state) => `input ${state.open ? "is-open" : "is-closed"}`}
        />
        <AutocompleteTrigger aria-label={f.trigger}>▾</AutocompleteTrigger>
        <AutocompleteContent className="popup list-popup">
          <AutocompleteList>
            <AutocompleteItem
              className="item"
              value="docs"
              label="Docs"
              render={<a href="#docs" />}
            >
              Docs
            </AutocompleteItem>
            {f.items.slice(0, 3).map((item) => (
              <AutocompleteItem
                key={item.value}
                className="item"
                value={item.value}
                label={item.label}
                render={(props, state) => (
                  <div {...props}>
                    {item.label}
                    {state.highlighted ? " ←" : ""}
                  </div>
                )}
              />
            ))}
          </AutocompleteList>
        </AutocompleteContent>
      </Autocomplete>
      <button>After</button>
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

export { mount }

// The playground harness metadata for this ported fixture.
export const example = {
  component: "autocomplete-render",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: autocomplete-render",
  source: "source-kit:apps/playground/src/fixtures/autocomplete-render/react.tsx",
};
