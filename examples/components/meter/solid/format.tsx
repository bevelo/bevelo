// The Solid port of components/meter/react/format.tsx (meter-format): the same
// meters and readouts, using @bevelo/solid.
import { For } from "solid-js";
import { Meter, MeterIndicator, MeterLabel, MeterTrack, MeterValue } from "@bevelo/solid";

const meters: {
  label: string;
  value: number;
  max?: number;
  format?: Intl.NumberFormatOptions | ((value: number) => string);
  locale?: string;
}[] = [
  { label: "Storage", value: 120, max: 250, format: { style: "unit", unit: "gigabyte" } },
  { label: "Budget", value: 1840, max: 2500, format: { style: "currency", currency: "USD", maximumFractionDigits: 0 } },
  { label: "Seats", value: 18, max: 25, format: (seats: number) => `${seats} of 25 seats` },
  { label: "Auslastung", value: 40, locale: "de-DE" },
];

/** format and locale shape the value text the readout shows and assistive technology reads. */
export function Example() {
  return (
    <div data-slot="stack">
      <For each={meters}>
        {(meter) => (
          <Meter {...meter} showLabel>
            <MeterLabel>{meter.label}</MeterLabel>
            <MeterValue />
            <MeterTrack>
              <MeterIndicator />
            </MeterTrack>
          </Meter>
        )}
      </For>
    </div>
  );
}
