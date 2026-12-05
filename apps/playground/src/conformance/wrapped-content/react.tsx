// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteInput,
  AutocompleteLabel,
} from "@bevelo/react/autocomplete";
import { Combobox, ComboboxContent, ComboboxInput, ComboboxLabel } from "@bevelo/react/combobox";
import { Select, SelectContent, SelectLabel, SelectTrigger, SelectValue } from "@bevelo/react/select";
import {
  TriggerMenu,
  TriggerMenuContent,
  TriggerMenuInput,
  TriggerMenuItem,
  TriggerMenuList,
} from "@bevelo/react/trigger-menu";
import type { TriggerMenuDataItem } from "@bevelo/react/trigger-menu";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { wrappedContentFixture as f } from "../../../../../e2e/conformance/fixtures/wrapped-content";
import "../combobox/styles.css";

// Data roots whose content sits inside a fragment or a wrapping element. Each
// renders that content, and no second list of its own.
function Fixture() {
  return (
    <div className="fixture">
      <button>Before</button>
      <Select options={f.items}>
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
        <TriggerMenuInput aria-label={f.triggerMenu} render={<textarea />} />
        <>
          <TriggerMenuContent className="popup">
            <TriggerMenuList>
              {(state) =>
                (state.items as TriggerMenuDataItem[]).map((item) => (
                  <TriggerMenuItem key={item.value} value={item.value} label={item.label} className="item">
                    {item.label}
                  </TriggerMenuItem>
                ))
              }
            </TriggerMenuList>
          </TriggerMenuContent>
        </>
      </TriggerMenu>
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
