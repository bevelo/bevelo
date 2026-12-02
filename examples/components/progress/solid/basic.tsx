// The Solid port of components/progress/react/basic.tsx (progress-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { Progress } from "@bevelo/solid";

/** label names the bar, showValue prints the value beside it. */
export function Example() {
  return <Progress value={42} label="Uploading report" showValue />;
}
