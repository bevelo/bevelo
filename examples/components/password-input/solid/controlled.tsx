// The Solid port of components/password-input/react/controlled.tsx (password-input-controlled): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Button, PasswordInput } from "@bevelo/solid";

/** Controlled: the host owns the text; reveal stays the user's. */
export function Example() {
  const [value, setValue] = createSignal("correct horse");
  return (
    <div class="stack">
      <PasswordInput value={value()} label="New password" onChange={setValue} />
      <div class="row">
        <Button label="Suggest one" onClick={() => setValue("battery-staple-19")} />
        <Button label="Clear" onClick={() => setValue("")} />
      </div>
      <p data-log>{value() === "" ? "empty" : value().length + " characters held by the host"}</p>
    </div>
  );
}
