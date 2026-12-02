// The Solid port of components/otp-input/react/basic.tsx (otp-input-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { OtpInput } from "@bevelo/solid";

/** Uncontrolled: every keystroke is reported and completion is reported once. */
export function Example() {
  const [code, setCode] = createSignal("");
  const [completed, setCompleted] = createSignal("nothing completed yet");
  return (
    <div class="stack">
      <OtpInput onChange={setCode} onComplete={setCompleted} />
      <p data-log>value: {code() === "" ? "(empty)" : code()}</p>
      <p data-log>completed: {completed()}</p>
    </div>
  );
}
