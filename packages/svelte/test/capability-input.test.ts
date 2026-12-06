// What Input and Textarea offer beyond their primitives' options, on Svelte:
// the field api a component instance exports.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import Input from "../src/input.svelte";
import InputGroup from "../src/input-group.svelte";
import Textarea from "../src/textarea.svelte";

interface FieldApi {
  value(): string;
  setValue(next: string): void;
  enter(): void;
  clear(): void;
  focus(): void;
}

const apps: Array<Record<string, unknown>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});

describe.each([
  ["capability(input.controller) drives the value, Enter, clear and focus", Input, "input"],
  ["capability(textarea.controller) drives the value, Enter, clear and focus", Textarea, "textarea"],
] as const)("capability parity: Svelte field api", (title, component, selector) => {
  it(title, () => {
    const onChange = vi.fn();
    const onEnter = vi.fn();
    const target = document.createElement("div");
    document.body.append(target);
    const app = mount(component as typeof Input, {
      target,
      props: { label: "Note", defaultValue: "a", clearable: true, onChange, onEnter },
    }) as unknown as { api(): FieldApi };
    apps.push(app as never);
    flushSync();
    const control = target.querySelector(selector) as HTMLInputElement;
    app.api().setValue("hello");
    flushSync();
    if (selector === "input") expect(onChange).toHaveBeenLastCalledWith("hello", expect.objectContaining({ reason: "imperative" }));
    else expect(onChange).toHaveBeenLastCalledWith("hello");
    expect(app.api().value()).toBe("hello");
    expect(control.value).toBe("hello");
    app.api().enter();
    expect(onEnter).toHaveBeenLastCalledWith("hello");
    app.api().clear();
    flushSync();
    if (selector === "input") expect(onChange).toHaveBeenLastCalledWith("", expect.objectContaining({ reason: expect.any(String) }));
    else expect(onChange).toHaveBeenLastCalledWith("");
    expect(document.activeElement).toBe(control);
    control.blur();
    app.api().focus();
    expect(document.activeElement).toBe(control);
  });
});

describe("capability parity: Svelte InputGroup", () => {
  it("capability(input-group.buttonClick) reports the trailing button's press", () => {
    const onButtonClick = vi.fn();
    const target = document.createElement("div");
    document.body.append(target);
    apps.push(mount(InputGroup, { target, props: { buttonLabel: "Search", onButtonClick } }) as never);
    flushSync();
    (target.querySelector("button") as HTMLButtonElement).click();
    flushSync();
    expect(onButtonClick).toHaveBeenCalledTimes(1);
    expect(onButtonClick.mock.calls[0]?.[0]).toBeInstanceOf(Event);
  });
});
