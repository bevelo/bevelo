// What <bevelo-otp-input> offers beyond its primitive's options.
//
// jsdom attaches ElementInternals without the form-value half, so the test
// records what the element hands `setFormValue`.

import { flush } from "@bevelo/core";
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import "../src/elements";

const values = new WeakMap<object, unknown>();

beforeAll(() => {
  const proto = ElementInternals.prototype as unknown as Record<string, unknown>;
  proto.setFormValue = function (this: object, value: unknown) {
    values.set(this, value);
  };
  proto.setValidity = function () {};
});

afterEach(() => {
  document.body.innerHTML = "";
});

describe("capability parity: <bevelo-otp-input>", () => {
  it("capability(otp-input.form) submits the code as a form-associated element", () => {
    const host = document.createElement("div");
    host.innerHTML = `<form id="verify"></form><bevelo-otp-input form="verify" name="code" length="4"></bevelo-otp-input>`;
    document.body.append(host);
    flush();
    const element = host.querySelector("bevelo-otp-input") as HTMLElement;
    // A form-associated element: the browser resolves its `form` attribute to the form owner.
    expect((customElements.get("bevelo-otp-input") as unknown as { formAssociated: boolean }).formAssociated).toBe(true);
    const cell = element.querySelector("input") as HTMLInputElement;
    cell.value = "7";
    cell.dispatchEvent(new InputEvent("input", { bubbles: true, data: "7", inputType: "insertText" }));
    flush();
    const submitted = values.get((element as unknown as { internals: object }).internals);
    expect(submitted instanceof FormData ? submitted.getAll("code") : [submitted]).toEqual(["7"]);
    expect(element.querySelector("input[type='hidden']")).toBeNull();
  });
});
