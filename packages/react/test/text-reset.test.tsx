// A form reset restores an uncontrolled text control's default a task later, so
// text typed before that task, and the value of a cancelled reset, both stay.

import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { Input } from "../src/input";
import { Textarea } from "../src/textarea";

let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  document.body.replaceChildren();
});

type Control = HTMLInputElement | HTMLTextAreaElement;

function type(control: Control, text: string): void {
  const proto = control instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(control, text);
  control.dispatchEvent(new Event("input", { bubbles: true }));
}
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)));

describe.each([
  ["Input", Input, "input"],
  ["Textarea", Textarea, "textarea"],
] as const)("%s in a form reset", (_name, Part, tag) => {
  function mount(): { form: HTMLFormElement; control: Control } {
    const host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
    act(() => root!.render(<form><Part label="Name" defaultValue="" /></form>));
    return { form: host.querySelector("form")!, control: host.querySelector<Control>(tag)! };
  }

  it("takes its default value again", async () => {
    const { form, control } = mount();
    act(() => type(control, "old"));
    act(() => form.reset());
    await settle();
    expect(control.value).toBe("");
  });

  it("keeps text typed right after the reset", async () => {
    const { form, control } = mount();
    act(() => form.reset());
    act(() => type(control, "new"));
    await settle();
    expect(control.value).toBe("new");
  });

  it("keeps its value when the reset is cancelled", async () => {
    const { form, control } = mount();
    act(() => type(control, "old"));
    form.addEventListener("reset", (event) => event.preventDefault());
    act(() => form.reset());
    await settle();
    expect(control.value).toBe("old");
  });
});
