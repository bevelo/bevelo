// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import {
  createNumberInputController,
  NumberInput,
  NumberInputControl,
  NumberInputGroup,
  NumberInputScrubArea,
} from "@bevelo/react/number-input";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { numberInputScrubFixture as f } from "../../../../../e2e/conformance/fixtures/number-input-scrub";
import "../forms/styles.css";

const controller = createNumberInputController();

function Fixture() {
  const [action, setAction] = React.useState("");
  const [commits] = React.useState<string[]>([]);
  return (
    <div className="fixture">
      <button>Before</button>
      <div role="toolbar" aria-label={f.toolbarLabel} className="row">
        <span className="number-input-scrub">{f.toolbarScrub}</span>
      </div>
      <table>
        <thead>
          <tr>
            <th className="number-input-scrub">{f.headerScrub}</th>
          </tr>
        </thead>
      </table>
      <NumberInput
        controller={controller}
        defaultValue={f.defaultValue}
        min={f.min}
        max={f.max}
        locale="en-US"
        onChange={(value) => setAction(String(value))}
      >
        <NumberInputGroup className="number-input-group">
          <NumberInputScrubArea className="number-input-scrub">{f.letterScrub}</NumberInputScrubArea>
          <NumberInputControl id={f.id} aria-label={f.label} className="number-input-control" />
        </NumberInputGroup>
        <div>
          <div>
            <div>
              <NumberInputScrubArea className="number-input-scrub">{f.nestedScrub}</NumberInputScrubArea>
            </div>
          </div>
        </div>
      </NumberInput>
      <button>After</button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
      <output role="status" aria-label="Committed">
        {commits.join(" ")}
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
