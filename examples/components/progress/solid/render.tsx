// The Solid port of components/progress/react/render.tsx (progress-render): the same
// composed parts, with a children function rendering the readout from the part state.
import { Progress, ProgressIndicator, ProgressLabel, ProgressTrack, ProgressValue } from "@bevelo/solid";

const charge = 18;

/** The readout and the indicator follow the bar's state. */
export function Example() {
  return (
    <Progress value={charge} label="Battery" showLabel>
      <ProgressLabel>Battery</ProgressLabel>
      <ProgressValue>{(state) => (state.status === "complete" ? "Charged" : `${state.text} charged`)}</ProgressValue>
      <ProgressTrack>
        <ProgressIndicator data-variant={charge < 20 ? "destructive" : undefined} />
      </ProgressTrack>
    </Progress>
  );
}
