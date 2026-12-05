// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { NumberInput, NumberInputControl, NumberInputIncrement } from "@bevelo/react/number-input";
import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
  SliderValue,
} from "@bevelo/react/slider";
import * as React from "react";
import { createRoot } from "react-dom/client";
import "../forms/styles.css";

function Fixture() {
  const [action, setAction] = React.useState("");
  return (
    <div className="fixture">
      <button>Before</button>
      <Slider defaultValue={40} onChange={(value) => setAction(`brightness:${String(value)}`)}>
        <SliderValue className="slider-value">{(state) => `Brightness ${state.text}`}</SliderValue>
        <SliderControl className="slider-control">
          <SliderTrack className="slider-track">
            <SliderIndicator
              className={(state) => `slider-indicator ${state.dragging ? "is-dragging" : "is-idle"}`}
              style={(state) => ({ opacity: state.dragging ? 0.5 : 1 })}
            />
            <SliderThumb className="slider-thumb" aria-label="Brightness" render={<span />}>
              {(state) => <span className="thumb-label">{state.thumbValue}</span>}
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
