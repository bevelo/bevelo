// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { Checkbox } from "@bevelo/react/checkbox";
import { Label } from "@bevelo/react/label";
import { NumberInput, NumberInputControl } from "@bevelo/react/number-input";
import { Radio, RadioGroup } from "@bevelo/react/radio";
import { Slider, SliderControl, SliderThumb, SliderTrack } from "@bevelo/react/slider";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { labelFixture } from "../../../../../e2e/conformance/fixtures/label";

const { email, plan, volume, terms, region, delivery, quantity } = labelFixture;

function Group({
  group,
  ...props
}: { group: typeof plan | typeof region } & React.ComponentProps<typeof RadioGroup>) {
  return (
    <RadioGroup id={group.id} className="radio-group" {...props}>
      {group.items.map((item) => (
        <Radio key={item.value} className="radio" value={item.value}>
          {item.label}
        </Radio>
      ))}
    </RadioGroup>
  );
}

function Fixture() {
  const [shown, setShown] = React.useState(false);
  return (
    <div className="fixture">
      <button>Before</button>
      <Label for={email.id}>{email.label}</Label>
      <input id={email.id} />
      <Label for={plan.id}>{plan.label}</Label>
      <Group group={plan} defaultValue={plan.defaultValue} />
      <Label for={volume.id}>{volume.label}</Label>
      <Slider inputId={volume.id} className="slider" defaultValue={volume.defaultValue}>
        <SliderControl>
          <SliderTrack className="slider-track">
            <SliderThumb className="slider-thumb" />
          </SliderTrack>
        </SliderControl>
      </Slider>
      <Label>
        <Checkbox className="checkbox" />
        {terms.label}
      </Label>
      <Label for={region.id}>{region.label}</Label>
      <Group group={region} disabled />
      <Label for={delivery.id}>{delivery.label}</Label>
      <Group group={delivery} aria-label={delivery.name} />
      <Label for={quantity.id}>{quantity.label}</Label>
      {shown ? (
        <NumberInput defaultValue={quantity.defaultValue}>
          <NumberInputControl id={quantity.id} />
        </NumberInput>
      ) : (
        <button onClick={() => setShown(true)}>{quantity.show}</button>
      )}
      <button>After</button>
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
