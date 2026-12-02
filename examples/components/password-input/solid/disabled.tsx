// The Solid port of components/password-input/react/disabled.tsx (password-input-disabled): the same
// props and visible behaviour, using @bevelo/solid.
import { PasswordInput } from "@bevelo/solid";

/** disabled: no typing, no reveal, the toggle leaves the tab order. */
export function Example() {
  return (
    <div class="stack">
      <PasswordInput defaultValue="cannot-edit" disabled label="Password" />
      <p class="muted">The wrapper carries data-disabled.</p>
    </div>
  );
}
