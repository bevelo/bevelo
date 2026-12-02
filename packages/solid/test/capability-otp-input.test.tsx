// What OtpInput offers beyond its primitive's options, on Solid.

import { render } from "solid-js/web";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { OtpInput } from "../src/otp-input";

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

describe("capability parity: Solid OtpInput", () => {
  it("capability(otp-input.form) joins the hidden carrier to a form elsewhere", () => {
    const container = document.createElement("div");
    document.body.append(container);
    dispose = render(() => <OtpInput name="code" form="verify" value="1234" length={4} />, container);
    const carrier = container.querySelector("input[type='hidden']") as HTMLInputElement;
    expect(carrier.getAttribute("form")).toBe("verify");
    expect(carrier.name).toBe("code");
    expect(carrier.value).toBe("1234");
  });
});
