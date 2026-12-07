// A radio group in a form: what a reset returns to, and what `required` blocks.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { RadioGroup } from "../src/radio";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  document.body.replaceChildren();
});

const items = ["a", "b", "c"].map((value) => ({ value, label: value }));
function mount(node: ReactNode): HTMLFormElement {
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => root!.render(<form>{node}</form>));
  return host.querySelector("form")!;
}
const pick = (form: HTMLFormElement, value: string) =>
  act(() => form.querySelector<HTMLElement>(`[role="radio"][data-value="${value}"]`)!.click());
const reset = async (form: HTMLFormElement) => {
  act(() => form.reset());
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)));
};
const shown = (form: HTMLFormElement) =>
  form.querySelector('[role="radio"][aria-checked="true"]')?.getAttribute("data-value") ?? null;
const submitted = (form: HTMLFormElement) => new FormData(form).get("plan");

it.each([
  [undefined, "c", null],
  ["b", "a", "b"],
  ["b", "c", "b"],
  ["b", "b", "b"],
])("with default %s, a reset after choosing %s returns to %s", async (defaultValue, choice, expected) => {
  const onChange = vi.fn();
  const form = mount(
    <RadioGroup name="plan" items={items} {...(defaultValue === undefined ? {} : { defaultValue })} onChange={onChange} />,
  );
  pick(form, choice);
  onChange.mockClear();
  await reset(form);
  expect([shown(form), submitted(form)]).toEqual([expected, expected]);
  expect(onChange.mock.calls.map(([value, details]) => [value, details.reason])).toEqual(
    choice === expected ? [] : [[expected ?? "", "reset"]],
  );
});

it("a controlled group keeps its value in a reset", async () => {
  const onChange = vi.fn();
  const form = mount(<RadioGroup name="plan" items={items} value="a" onChange={onChange} />);
  act(() => root!.render(<form><RadioGroup name="plan" items={items} value="c" onChange={onChange} /></form>));
  await reset(form);
  expect([shown(form), submitted(form)]).toEqual(["c", "c"]);
  expect(onChange).not.toHaveBeenCalled();
});

it("a required group blocks the submit and takes focus until a radio is chosen", () => {
  const form = mount(<RadioGroup name="plan" required items={items} />);
  expect(form.querySelector('[role="radiogroup"]')!.getAttribute("aria-required")).toBe("true");
  expect(form.reportValidity()).toBe(false);
  expect(document.activeElement?.getAttribute("data-value")).toBe("a");
  pick(form, "b");
  expect(form.reportValidity()).toBe(true);
});
