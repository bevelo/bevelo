// The Solid port of components/progress/react/format.tsx (progress-format): the same
// bars and readouts, using @bevelo/solid.
import { For } from "solid-js";
import { Progress, ProgressIndicator, ProgressLabel, ProgressTrack, ProgressValue } from "@bevelo/solid";

const bars: {
  label: string;
  value: number;
  max?: number;
  format?: Intl.NumberFormatOptions | ((value: number) => string);
  locale?: string;
}[] = [
  { label: "Download", value: 120, max: 250, format: { style: "unit", unit: "gigabyte" } },
  { label: "Video render", value: 87.25, format: { style: "percent", maximumFractionDigits: 1 } },
  { label: "Backup", value: 45, max: 60, format: (minutes: number) => `${60 - minutes} min left` },
  { label: "Synchronisierung", value: 40, locale: "de-DE" },
];

/** format and locale shape the value text the readout shows and assistive technology reads. */
export function Example() {
  return (
    <div data-slot="stack">
      <For each={bars}>
        {(bar) => (
          <Progress {...bar} showLabel>
            <ProgressLabel>{bar.label}</ProgressLabel>
            <ProgressValue />
            <ProgressTrack>
              <ProgressIndicator />
            </ProgressTrack>
          </Progress>
        )}
      </For>
    </div>
  );
}
