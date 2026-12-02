// The Solid port of components/progress/react/indeterminate.tsx (progress-indeterminate): the same
// props and visible behaviour, using @bevelo/solid.
import { Progress } from "@bevelo/solid";

/** No value: work is happening without claiming how much. */
export function Example() {
  return (
    <div class="stack">
      <Progress label="Waiting for the server" showValue />
      <p class="muted">
        aria-valuenow and the data-value/data-percent hooks are absent, and the element
        carries data-indeterminate.
      </p>
    </div>
  );
}
