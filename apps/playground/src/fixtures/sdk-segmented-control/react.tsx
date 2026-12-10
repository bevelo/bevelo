// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import {
  createSegmentedControlController,
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@bevelo/react/segmented-control"
import * as React from "react"
import { createRoot } from "react-dom/client"
import {
  indicatorOptions,
  segmentedControlOptions,
} from "../../../tests/fixtures/page"
import { segmentedControlFixture } from "../../../tests/fixtures/segmented-control"

const controller = createSegmentedControlController()

const entries = (form: HTMLFormElement) =>
  Array.from(new FormData(form), ([key, value]) => `${key}=${value}`).join("&")

function Fixture() {
  const [action, setAction] = React.useState("")
  const [submitted, setSubmitted] = React.useState("")
  const { cancel, ...options } = segmentedControlOptions()
  return (
    <form
      className="fixture"
      onSubmit={(event) => {
        event.preventDefault()
        setSubmitted(entries(event.currentTarget))
      }}
    >
      <button type="button">Before</button>
      <SegmentedControl
        aria-label={segmentedControlFixture.label}
        name={segmentedControlFixture.name}
        controller={controller}
        {...options}
        onChange={(value, details) => {
          if (value === cancel) {
            return details.cancel()
          }
          setAction(`${value}:${details.reason}`)
        }}
      >
        <SegmentedControlIndicator {...indicatorOptions()} />
        {segmentedControlFixture.items.map((item) => (
          <SegmentedControlItem
            key={item.value}
            value={item.value}
            disabled={item.disabled}
          >
            {item.label}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
      <button type="button">After</button>
      <button type="submit">Save</button>
      <button type="reset">Reset</button>
      <button type="button" onClick={() => controller.setValue("calendar")}>
        Show calendar
      </button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
      <output aria-label="Submitted">{submitted}</output>
    </form>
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
  component: "sdk-segmented-control",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: segmented-control",
  source: "source-kit:apps/playground/src/fixtures/segmented-control/react.tsx",
};
