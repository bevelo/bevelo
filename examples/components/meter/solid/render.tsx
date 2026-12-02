// The Solid port of components/meter/react/render.tsx (meter-render): the same
// composed parts, with a children function rendering the readout from the part state.
import { Meter, MeterIndicator, MeterLabel, MeterTrack, MeterValue } from "@bevelo/solid";

const used = 91;

/** The readout and the indicator follow the meter's state. */
export function Example() {
  return (
    <Meter value={used} label="Disk" showLabel>
      <MeterLabel>Disk</MeterLabel>
      <MeterValue>{(state) => `${state.text} used`}</MeterValue>
      <MeterTrack>
        <MeterIndicator data-variant={used >= 90 ? "destructive" : undefined} />
      </MeterTrack>
    </Meter>
  );
}
