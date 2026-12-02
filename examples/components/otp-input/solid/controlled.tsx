// The Solid port of components/otp-input/react/controlled.tsx (otp-input-controlled): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Button, OtpInput } from "@bevelo/solid";

/** Controlled: the cells render what the host passes; buttons write it directly. */
export function Example() {
  const [code, setCode] = createSignal("");
  return (
    <div class="stack">
      <OtpInput value={code()} label="Verification code" onChange={setCode} />
      <div class="row">
        <Button label="Fill 123456" onClick={() => setCode("123456")} />
        <Button label="Clear" onClick={() => setCode("")} />
      </div>
      <p data-log>value: {code() === "" ? "(empty)" : code()}</p>
    </div>
  );
}
