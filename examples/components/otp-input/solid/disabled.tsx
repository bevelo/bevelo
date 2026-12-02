// The Solid port of components/otp-input/react/disabled.tsx (otp-input-disabled): the same
// props and visible behaviour, using @bevelo/solid.
import { OtpInput } from "@bevelo/solid";

/** disabled with a partial code: cells stay rendered, tab stops are gone. */
export function Example() {
  return (
    <div class="stack">
      <OtpInput value="48" disabled label="Verification code" />
      <p class="muted">
        The group is aria-disabled and every cell has tabindex -1; the stylesheet dims the
        group through data-disabled.
      </p>
    </div>
  );
}
