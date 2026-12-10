// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import {
  NumberInput,
  NumberInputIncrement,
  NumberInputControl,
} from "@bevelo/react/number-input"
import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
  SliderValue,
} from "@bevelo/react/slider"
import * as React from "react"
import { createRoot } from "react-dom/client"

// Parts rendered as other elements, and from their state. One fixture covers
// Slider and Number Input.
function Fixture() {
  const [action, setAction] = React.useState("")
  return (
    <div className="fixture">
      <button>Before</button>
      <Slider
        defaultValue={40}
        onChange={(value) => setAction(`brightness:${value}`)}
      >
        <SliderValue className="slider-value">
          {(state) => `Brightness ${state.text}`}
        </SliderValue>
        <SliderControl className="slider-control">
          <SliderTrack className="slider-track">
            <SliderIndicator
              className={(state) =>
                `slider-indicator ${state.dragging ? "is-dragging" : "is-idle"}`
              }
              style={(state) => ({ opacity: state.dragging ? 0.5 : 1 })}
            />
            <SliderThumb
              className="slider-thumb"
              aria-label="Brightness"
              render={<span />}
            >
              {(state) => (
                <span className="thumb-label">{state.thumbValue}</span>
              )}
            </SliderThumb>
          </SliderTrack>
        </SliderControl>
      </Slider>
      <NumberInput defaultValue={8} max={9} aria-label="Count">
        <NumberInputControl aria-label="Count" />
        <NumberInputIncrement aria-label="Increase count">
          {(state) => (state.disabled ? "At most" : "More")}
        </NumberInputIncrement>
      </NumberInput>
      <button>After</button>
      <output role="status" aria-label="Last action">
        {action}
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
  component: "slider-render",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: slider-render",
  source: "source-kit:apps/playground/src/fixtures/slider-render/react.tsx",
};
