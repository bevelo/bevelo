// What OtpInput offers beyond its primitive's options, on Vue.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { OtpInput } from "../src/otp-input";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("capability parity: Vue OtpInput", () => {
  it("capability(otp-input.form) joins the hidden carrier to a form elsewhere", () => {
    const wrapper = mount(OtpInput, { props: { name: "code", form: "verify", value: "1234", length: 4 }, attachTo: document.body });
    const carrier = wrapper.find("input[type='hidden']").element as HTMLInputElement;
    expect(carrier.getAttribute("form")).toBe("verify");
    expect(carrier.name).toBe("code");
    expect(carrier.value).toBe("1234");
  });
});
