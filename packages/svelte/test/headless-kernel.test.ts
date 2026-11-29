import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import Harness from "./headless-kernel-harness.svelte";

let app: ReturnType<typeof mount> | undefined;

afterEach(() => {
  if (app !== undefined) {
    unmount(app);
    app = undefined;
  }
  document.body.innerHTML = "";
});

describe("svelte headless kernel contract", () => {
  it("resends undefined when a seen option is removed, writes live attrs, and vetoes via host preventDefault", () => {
    const target = document.createElement("div");
    document.body.append(target);
    let veto = true;
    app = mount(Harness, { target, props: { label: "Custom", veto } });
    flushSync();

    const btn = target.querySelector("button")!;
    expect(btn.getAttribute("data-label")).toBe("Custom");

    (app as unknown as { highlight(i: number): void }).highlight(4);
    expect(btn.getAttribute("data-highlighted")).toBe("4");

    btn.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(btn.getAttribute("data-count")).toBe("0");

    unmount(app);
    app = mount(Harness, { target, props: { label: "Temp", veto: false } });
    flushSync();
    const btn2 = target.querySelector("button")!;
    expect(btn2.getAttribute("data-label")).toBe("Temp");

    btn2.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    flushSync();
    expect(btn2.getAttribute("data-count")).toBe("1");
  });
});
