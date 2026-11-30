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
  it("resends undefined when a seen option is removed, writes live attrs with zero attrs re-eval, and isolates selects", () => {
    const target = document.createElement("div");
    document.body.append(target);
    let attrsEval = 0;
    const itemEval = [0, 0, 0];
    let veto = true;
    app = mount(Harness, {
      target,
      props: {
        label: "Custom",
        veto,
        onAttrsEval: () => {
          attrsEval += 1;
        },
        onItemEval: (index: number) => {
          itemEval[index] = (itemEval[index] ?? 0) + 1;
        },
      },
    });
    flushSync();

    const btn = target.querySelector("button")!;
    expect(btn.getAttribute("data-label")).toBe("Custom");
    const evalsBeforeLive = attrsEval;

    (app as unknown as { highlight(i: number): void }).highlight(4);
    flushSync();
    expect(btn.getAttribute("data-highlighted")).toBe("4");
    expect(attrsEval).toBe(evalsBeforeLive);

    const itemEvalBeforeSelect = [...itemEval];
    (app as unknown as { select(i: number): void }).select(1);
    flushSync();
    expect(target.querySelector('[data-testid="sv-item-1"]')?.getAttribute("aria-selected")).toBe("true");
    expect(itemEval[2]).toBe(itemEvalBeforeSelect[2]);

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
