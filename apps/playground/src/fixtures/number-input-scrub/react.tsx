// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import {
  createNumberInputController,
  NumberInput,
  NumberInputControl,
  NumberInputGroup,
  NumberInputScrubArea,
} from "@bevelo/react/number-input"
import * as React from "react"
import { createRoot } from "react-dom/client"
import { numberInputScrubFixture as f } from "../../../tests/fixtures/number-input-scrub"

const controller = createNumberInputController()

function Fixture() {
  const [action, setAction] = React.useState("")
  const [commits, setCommits] = React.useState<string[]>([])
  return (
    <div className="fixture">
      <button>Before</button>
      <div role="toolbar" aria-label={f.toolbarLabel} className="row">
        <NumberInputScrubArea
          controller={controller}
          className="number-input-scrub"
        >
          {f.toolbarScrub}
        </NumberInputScrubArea>
      </div>
      <table>
        <thead>
          <tr>
            <NumberInputScrubArea
              controller={controller}
              render={<th />}
              className="number-input-scrub"
            >
              {f.headerScrub}
            </NumberInputScrubArea>
          </tr>
        </thead>
      </table>
      <NumberInput
        id={f.id}
        controller={controller}
        defaultValue={f.defaultValue}
        min={f.min}
        max={f.max}
        locale="en-US"
        onChange={(value) => setAction(String(value))}
        onCommit={(value) =>
          setCommits((list) => [...list, String(value)])
        }
      >
        <NumberInputGroup className="number-input-group">
          <NumberInputScrubArea className="number-input-scrub">
            {f.letterScrub}
          </NumberInputScrubArea>
          <NumberInputControl
            aria-label={f.label}
            className="number-input-control"
          />
        </NumberInputGroup>
        <div>
          <div>
            <div>
              <NumberInputScrubArea className="number-input-scrub">
                {f.nestedScrub}
              </NumberInputScrubArea>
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
  component: "number-input-scrub",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: number-input-scrub",
  source: "source-kit:apps/playground/src/fixtures/number-input-scrub/react.tsx",
};
