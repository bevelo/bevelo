// The Solid port of components/progress/react/range.tsx (progress-range): the same
// props and visible behaviour, using @bevelo/solid.
import { Progress } from "@bevelo/solid";

/** valueText replaces the percentage for both the announcement and the print. */
export function Example() {
  return (
    <Progress
      min={0}
      max={10}
      value={7}
      valueText="7 of 10 files copied"
      showValue
      label="Files copied"
    />
  );
}
