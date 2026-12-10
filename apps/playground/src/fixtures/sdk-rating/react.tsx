// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import { Field, FieldLabel } from "@bevelo/react/field"
import {
  createRatingController,
  Rating,
  RatingItem,
} from "@bevelo/react/rating"
import * as React from "react"
import { createRoot } from "react-dom/client"
import { ratingOptions } from "../../../tests/fixtures/page"
import { ratingFixture } from "../../../tests/fixtures/rating"

const { quality, value, average, scored } = ratingFixture
const controller = createRatingController()

const entries = (form: HTMLFormElement) =>
  Array.from(new FormData(form), ([key, entry]) => `${key}=${entry}`).join("&")

function Fixture() {
  const [action, setAction] = React.useState("")
  const [submitted, setSubmitted] = React.useState("")
  const { cancel, disabled, field } = ratingOptions()
  return (
    <form
      className="fixture"
      onSubmit={(event) => {
        event.preventDefault()
        setSubmitted(entries(event.currentTarget))
      }}
    >
      <button type="button">Before</button>
      <Rating
        aria-label={quality.label}
        name={quality.name}
        defaultValue={quality.defaultValue}
        disabled={disabled}
        controller={controller}
        onChange={(score, details) => {
          if (score === cancel) {
            return details.cancel()
          }
          setAction(`${score}:${details.reason}`)
        }}
      >
        <RatingItem>
          {({ fill }) => <span className="star">{fill}</span>}
        </RatingItem>
      </Rating>
      <button type="button">After</button>
      <Rating
        aria-label={value.label}
        name={value.name}
        step={value.step}
        deselectable
      />
      <Rating
        value={average.value}
        getValueLabel={average.getValueLabel}
        readOnly
      />
      {field && (
        <Field>
          <FieldLabel>{scored.label}</FieldLabel>
          <Rating
            value={average.value}
            getValueLabel={average.getValueLabel}
            readOnly
          />
        </Field>
      )}
      <button type="submit">Save</button>
      <button type="reset">Reset</button>
      <button type="button" onClick={() => controller.setValue(5)}>
        Rate five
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
  component: "sdk-rating",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: rating",
  source: "source-kit:apps/playground/src/fixtures/rating/react.tsx",
};
