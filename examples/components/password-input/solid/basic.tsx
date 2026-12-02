// The Solid port of components/password-input/react/basic.tsx (password-input-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { PasswordInput } from "@bevelo/solid";

/** Uncontrolled: the field keeps the password, the host only sees its length. */
export function Example() {
  const [length, setLength] = createSignal(0);
  return (
    <div class="stack">
      <PasswordInput onChange={(next) => setLength(next.length)} />
      <p data-log>{length() === 0 ? "empty" : length() + " characters typed"}</p>
      <p class="muted">
        The Show/Hide button is part of the component; pressing it keeps the caret in the field.
      </p>
    </div>
  );
}
