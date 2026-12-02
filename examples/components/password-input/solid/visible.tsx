// The Solid port of components/password-input/react/visible.tsx (password-input-visible): the same
// props and visible behaviour, using @bevelo/solid.
import { PasswordInput } from "@bevelo/solid";

/** visible=true swaps the starting state; the user owns the toggle after mount. */
export function Example() {
  return (
    <div class="stack">
      <PasswordInput defaultValue="trial-code-4821" visible label="Trial password" />
      <p class="muted">
        Only the starting state comes from the prop; after mount the toggle belongs to the
        user.
      </p>
    </div>
  );
}
