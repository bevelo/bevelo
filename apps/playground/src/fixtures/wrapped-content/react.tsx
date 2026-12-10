// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteInput,
  AutocompleteLabel,
} from "@bevelo/react/autocomplete"
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxLabel,
} from "@bevelo/react/combobox"
import {
  Select,
  SelectContent,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@bevelo/react/select"
import {
  TriggerMenu,
  TriggerMenuContent,
  TriggerMenuInput,
  TriggerMenuList,
} from "@bevelo/react/trigger-menu"
import * as React from "react"
import { createRoot } from "react-dom/client"
import { wrappedContentFixture as f } from "../../../tests/fixtures/wrapped-content"

// Data roots whose content sits inside a fragment or a wrapping element. Each
// renders that content, and no second list of its own.
function Fixture() {
  return (
    <div className="fixture">
      <button>Before</button>
      <Select items={f.items}>
        <SelectLabel>{f.select}</SelectLabel>
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <>
          <SelectContent className="popup" />
        </>
      </Select>
      <Combobox items={f.items}>
        <ComboboxLabel>{f.combobox}</ComboboxLabel>
        <ComboboxInput />
        <div>
          <ComboboxContent className="popup" />
        </div>
      </Combobox>
      <Autocomplete items={f.items}>
        <AutocompleteLabel>{f.autocomplete}</AutocompleteLabel>
        <AutocompleteInput />
        <div>
          <AutocompleteContent className="popup" />
        </div>
      </Autocomplete>
      <TriggerMenu triggers={[{ char: "@", items: f.items }]}>
        <TriggerMenuInput aria-label={f.triggerMenu} />
        <>
          <TriggerMenuContent className="popup">
            <TriggerMenuList />
          </TriggerMenuContent>
        </>
      </TriggerMenu>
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
  component: "wrapped-content",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: wrapped-content",
  source: "source-kit:apps/playground/src/fixtures/wrapped-content/react.tsx",
};
