// The Solid port of components/otp-input/react/alphanumeric.tsx (otp-input-alphanumeric): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { OtpInput } from "@bevelo/solid";

/** alphanumeric: letters are accepted where a numeric code would refuse them. */
export function Example() {
  const [code, setCode] = createSignal("");
  return (
    <div class="stack">
      <OtpInput type="alphanumeric" label="Backup code" onChange={setCode} />
      <p data-log>value: {code() === "" ? "(empty)" : code()}</p>
    </div>
  );
}
