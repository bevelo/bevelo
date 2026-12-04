// What the form controls offer beyond their primitives' options, as custom
// elements: the `api` getter's methods, form association, compound groups and
// custom rendering through slots.
//
// jsdom attaches ElementInternals without the form-value and validity half, so
// the test records what an element hands those two calls.

import { flush } from "@bevelo/core";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import "../src/elements";

interface Recorded {
  value: unknown;
  validity: ValidityStateFlags | undefined;
}

const recorded = new WeakMap<object, Recorded>();

beforeAll(() => {
  const proto = ElementInternals.prototype as unknown as Record<string, unknown>;
  proto.setFormValue = function (this: object, value: unknown) {
    const entry = recorded.get(this) ?? { value: undefined, validity: undefined };
    entry.value = value;
    recorded.set(this, entry);
  };
  proto.setValidity = function (this: object, flags?: ValidityStateFlags) {
    const entry = recorded.get(this) ?? { value: undefined, validity: undefined };
    entry.validity = flags;
    recorded.set(this, entry);
  };
});

afterEach(() => {
  document.body.innerHTML = "";
});

function internalsOf(element: Element): Recorded | undefined {
  return recorded.get((element as unknown as { internals: object }).internals);
}

/** What the element submits, as a list of entries. */
function submitted(element: Element): unknown[] {
  const value = internalsOf(element)?.value;
  if (value instanceof FormData) return value.getAll(element.getAttribute("name") ?? "");
  return value === null || value === undefined ? [] : [value];
}

/** Mounts `markup` inside a form and returns its first element. */
function mount<T extends HTMLElement = HTMLElement & { api: never }>(markup: string): T {
  const form = document.createElement("form");
  form.innerHTML = markup;
  document.body.append(form);
  flush();
  return form.firstElementChild as T;
}

type WithApi<Api> = HTMLElement & { readonly api: Api };

describe("capability parity: form-control elements", () => {
  it("capability(switch.controller) toggles and sets through the api getter", () => {
    const element = mount<WithApi<{ toggle(): void; checked(): boolean; setChecked(next: boolean): void }>>(
      `<bevelo-switch aria-label="Wi-Fi" name="wifi"></bevelo-switch>`,
    );
    const onChange = vi.fn();
    element.addEventListener("bevelo-change", (event) => onChange((event as CustomEvent).detail));
    element.api.toggle();
    flush();
    expect(onChange).toHaveBeenLastCalledWith([true, expect.objectContaining({ reason: expect.any(String) })]);
    expect(element.api.checked()).toBe(true);
    expect(element.querySelector("[role='switch']")?.getAttribute("aria-checked")).toBe("true");
    expect(submitted(element)).toEqual(["on"]);
    element.api.setChecked(false);
    flush();
    expect(element.querySelector("[role='switch']")?.getAttribute("aria-checked")).toBe("false");
    expect(submitted(element)).toEqual([]);
  });

  it("capability(switch.required) reports valueMissing until the switch is on", () => {
    const element = mount<WithApi<{ toggle(): void }>>(`<bevelo-switch aria-label="Terms" name="terms" required></bevelo-switch>`);
    expect(internalsOf(element)?.validity).toEqual({ valueMissing: true });
    element.api.toggle();
    flush();
    expect(internalsOf(element)?.validity).toEqual({});
  });
});
