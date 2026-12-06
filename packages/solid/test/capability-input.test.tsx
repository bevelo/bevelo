// What Input and Textarea offer beyond their primitives' options, on Solid: the
// field controllers.

import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Input, createInputController } from "../src/input";
import { InputGroup } from "../src/input-group";
import { Textarea, createTextareaController } from "../src/textarea";

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

describe("capability parity: Solid field api", () => {
  it.each([
    ["capability(input.controller) drives the value, Enter, clear and focus", "input"],
    ["capability(textarea.controller) drives the value, Enter, clear and focus", "textarea"],
  ] as const)("%s", (_title, selector) => {
    const onChange = vi.fn();
    const onEnter = vi.fn();
    const container = document.createElement("div");
    document.body.append(container);
    const controller = selector === "input" ? createInputController() : createTextareaController();
    const props = { label: "Note", defaultValue: "a", clearable: true, onChange, onEnter };
    dispose = render(
      () =>
        selector === "input" ? (
          <Input {...props} controller={controller} />
        ) : (
          <Textarea {...props} controller={controller} />
        ),
      container,
    );
    const control = container.querySelector(selector) as HTMLInputElement;
    controller.setValue("hello");
    if (selector === "input") expect(onChange).toHaveBeenLastCalledWith("hello", expect.objectContaining({ reason: "imperative" }));
    else expect(onChange).toHaveBeenLastCalledWith("hello");
    expect(controller.value()).toBe("hello");
    expect(control.value).toBe("hello");
    controller.enter();
    expect(onEnter).toHaveBeenLastCalledWith("hello");
    controller.clear();
    if (selector === "input") expect(onChange).toHaveBeenLastCalledWith("", expect.objectContaining({ reason: expect.any(String) }));
    else expect(onChange).toHaveBeenLastCalledWith("");
    expect(document.activeElement).toBe(control);
    control.blur();
    controller.focus();
    expect(document.activeElement).toBe(control);
  });
});

describe("capability parity: Solid InputGroup", () => {
  it("capability(input-group.buttonClick) reports the trailing button's press", () => {
    const onButtonClick = vi.fn();
    const container = document.createElement("div");
    document.body.append(container);
    dispose = render(() => <InputGroup buttonLabel="Search" onButtonClick={onButtonClick} />, container);
    (container.querySelector("button") as HTMLButtonElement).click();
    expect(onButtonClick).toHaveBeenCalledTimes(1);
    expect(onButtonClick.mock.calls[0]?.[0]).toBeInstanceOf(Event);
  });
});
