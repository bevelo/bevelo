// The Solid port of components/input/react/invalid.tsx (input-invalid): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Input } from "@bevelo/solid";

/** invalid mirrors aria-invalid; describedBy points at the host's message. */
export function Example() {
  const [value, setValue] = createSignal("not-an-address");
  const invalid = () => !value().includes("@");
  return (
    <div class="stack">
      <Input
        label="Contact email"
        type="email"
        value={value()}
        invalid={invalid()}
        describedBy={invalid() ? "contact-email-error" : ""}
        onChange={setValue}
      />
      {invalid() ? (
        <p class="muted" id="contact-email-error">
          Enter an address containing @.
        </p>
      ) : (
        <p class="muted">Address looks plausible.</p>
      )}
    </div>
  );
}
