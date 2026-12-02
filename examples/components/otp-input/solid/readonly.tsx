// The Solid port of components/otp-input/react/readonly.tsx (otp-input-readonly): the same
// props and visible behaviour, using @bevelo/solid.
import { OtpInput } from "@bevelo/solid";

/** readOnly: the code stays readable and focusable, nothing can change it. */
export function Example() {
  return (
    <div class="stack">
      <OtpInput value="482915" readOnly label="Code sent to your phone" />
      <p class="muted">
        Typing, Backspace and paste are refused; the cells keep their tab stop and carry
        aria-readonly.
      </p>
    </div>
  );
}
