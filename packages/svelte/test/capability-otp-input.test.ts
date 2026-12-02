// What OtpInput offers beyond its primitive's options, on Svelte.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import OtpInput from "../src/otp-input.svelte";

const apps: Array<Record<string, unknown>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});

describe("capability parity: Svelte OtpInput", () => {
  it("capability(otp-input.form) joins the hidden carrier to a form elsewhere", () => {
    const target = document.createElement("div");
    document.body.append(target);
    apps.push(mount(OtpInput, { target, props: { name: "code", form: "verify", value: "1234", length: 4 } }) as never);
    flushSync();
    const carrier = target.querySelector("input[type='hidden']") as HTMLInputElement;
    expect(carrier.getAttribute("form")).toBe("verify");
    expect(carrier.name).toBe("code");
    expect(carrier.value).toBe("1234");
  });
});
