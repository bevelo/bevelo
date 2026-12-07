// A form reset restores an uncontrolled text control's default a task later, so
// text typed before that task, and the value of a cancelled reset, both stay.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { Input } from "../src/input";
import { NumberInput } from "../src/number-input";
import { OTPInput } from "../src/otp-input";
import { PasswordInput, PasswordInputControl } from "../src/password-input";
import { Textarea } from "../src/textarea";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  document.body.replaceChildren();
});

type Control = HTMLInputElement | HTMLTextAreaElement;

function type(control: Control, text: string): void {
  const proto = control instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
  act(() => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(control, text);
    control.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
  });
}
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)));

const CONTROLS: readonly (readonly [string, ReactNode, string])[] = [
  ["Input", <Input label="Name" defaultValue="" />, "input"],
  ["Textarea", <Textarea label="Name" defaultValue="" />, "textarea"],
  ["NumberInput", <NumberInput label="Count" />, '[data-slot="number-input-control"]'],
  ["OTPInput", <OTPInput maxLength={6} />, '[data-slot="otp-input-control"]'],
  [
    "PasswordInput",
    <PasswordInput>
      <PasswordInputControl aria-label="Password" />
    </PasswordInput>,
    '[data-part="input"]',
  ],
];

describe.each(CONTROLS)("%s in a form reset", (_name, node, selector) => {
  function mount(): { form: HTMLFormElement; control: Control } {
    const host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
    act(() => root!.render(<form>{node}</form>));
    return { form: host.querySelector("form")!, control: host.querySelector<Control>(selector)! };
  }

  it("takes its default value again", async () => {
    const { form, control } = mount();
    type(control, "12");
    act(() => form.reset());
    await settle();
    expect(control.value).toBe("");
  });

  it("keeps text typed right after the reset", async () => {
    const { form, control } = mount();
    type(control, "12");
    act(() => form.reset());
    type(control, "34");
    await settle();
    expect(control.value).toBe("34");
  });

  it("keeps the same text typed again right after the reset", async () => {
    const { form, control } = mount();
    type(control, "12");
    act(() => form.reset());
    type(control, "12");
    await settle();
    expect(control.value).toBe("12");
  });

  it("keeps its value when the reset is cancelled", async () => {
    const { form, control } = mount();
    type(control, "12");
    form.addEventListener("reset", (event) => event.preventDefault());
    act(() => form.reset());
    await settle();
    expect(control.value).toBe("12");
  });
});
