// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { Field, FieldDescription, FieldLabel } from "@bevelo/react/field";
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
import { serialize, sliderFixture as f, sliderOptions } from "../../../../../e2e/conformance/fixtures/slider";
import "../forms/styles.css";

function Fixture() {
  const options = sliderOptions();
  const [action, setAction] = React.useState("");
  const [commits] = React.useState<string[]>([]);
  const [submitted, setSubmitted] = React.useState("");
  const [volume, setVolume] = React.useState(options.volume);
  const report = (name: string, value: number | number[]) => setAction(`${name}:${String(value)}`);
  const shared = {
    orientation: options.orientation,
    disabled: options.disabled,
  };

  return (
    <div className="fixture">
      <button>Before</button>
      <form
        className="form"
        aria-label={f.formLabel}
        onSubmit={(event) => {
          event.preventDefault();
          setSubmitted(serialize(event.currentTarget));
        }}
      >
        <Field>
          <FieldLabel>{f.volume.label}</FieldLabel>
          <Slider
            {...shared}
            name={f.volume.name}
            {...(options.controlled ? { value: volume } : { defaultValue: options.volume })}
            onChange={(value) => {
              report(f.volume.name, value);
              setVolume(value as number);
            }}
          >
            <SliderValue className="slider-value" />
            <SliderControl className="slider-control">
              <SliderTrack className="slider-track">
                <SliderIndicator className="slider-indicator" />
                <SliderThumb className="slider-thumb" />
              </SliderTrack>
            </SliderControl>
          </Slider>
          <FieldDescription>{f.volume.description}</FieldDescription>
        </Field>

        <Field>
          <FieldLabel>{f.price.label}</FieldLabel>
          <Slider
            {...shared}
            name={f.price.name}
            defaultValue={options.price}
            onChange={(value) => report(f.price.name, value)}
          >
            <SliderValue className="slider-value" />
            <SliderControl className="slider-control">
              <SliderTrack className="slider-track">
                <SliderIndicator className="slider-indicator" />
                {f.price.thumbs.map((label, index) => (
                  <SliderThumb key={label} index={index} className="slider-thumb" aria-label={label} />
                ))}
              </SliderTrack>
            </SliderControl>
          </Slider>
        </Field>

        <div className="row">
          <button type="submit">Save</button>
          <button type="reset">Reset</button>
        </div>
      </form>
      <button>After</button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
      <output role="status" aria-label="Committed">
        {commits.join(" ")}
      </output>
      <output role="status" aria-label="Submitted">
        {submitted}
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
