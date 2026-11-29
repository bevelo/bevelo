// Fifteenth composition proof: focus preservation primitives with no component.
// keepFocus covers framework replacement timing; bindPressKeepsFocus covers
// pointer focus theft in a combobox-style region.

import { bindPressKeepsFocus, keepFocus } from "@ui-kit/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

async function microtasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe("focus keep composition", () => {
  it("restores focus to the replacement element a framework rendered anew", async () => {
    const original = document.createElement("button");
    original.textContent = "original";
    const replacement = document.createElement("button");
    replacement.textContent = "replacement";
    document.body.append(original);
    original.focus();

    original.remove();
    document.body.append(replacement);
    keepFocus(() => replacement);
    await microtasks();

    expect(document.activeElement).toBe(replacement);
  });

  it("does not steal focus back from another real control", async () => {
    vi.useFakeTimers();
    const moved = document.createElement("button");
    const outside = document.createElement("input");
    document.body.append(moved, outside);
    outside.focus();

    keepFocus(() => moved);
    await microtasks();
    vi.runAllTimers();
    await microtasks();

    expect(document.activeElement).toBe(outside);
  });

  it("cancellation prevents both scheduled restores", async () => {
    vi.useFakeTimers();
    const target = document.createElement("button");
    document.body.append(target);

    const cancel = keepFocus(() => target);
    cancel();
    await microtasks();
    vi.runAllTimers();
    await microtasks();

    expect(document.activeElement).toBe(document.body);
  });

  it("presses on auxiliary controls are cancelled without cancelling click", () => {
    const input = document.createElement("input");
    const listbox = document.createElement("div");
    const option = document.createElement("button");
    option.textContent = "alpha";
    listbox.append(option);
    document.body.append(input, listbox);
    input.focus();
    bindPressKeepsFocus(listbox);

    const pointer = new MouseEvent("pointerdown", { bubbles: true, cancelable: true });
    const mouse = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    let clicks = 0;
    option.addEventListener("click", () => {
      clicks += 1;
    });
    option.dispatchEvent(pointer);
    option.dispatchEvent(mouse);
    option.click();

    expect(pointer.defaultPrevented).toBe(true);
    expect(mouse.defaultPrevented).toBe(true);
    expect(clicks).toBe(1);
    expect(document.activeElement).toBe(input);
  });

  it("text entry inside the region may still take focus", () => {
    const listbox = document.createElement("div");
    const search = document.createElement("input");
    listbox.append(search);
    document.body.append(listbox);
    bindPressKeepsFocus(listbox);

    const pointer = new MouseEvent("pointerdown", { bubbles: true, cancelable: true });
    search.dispatchEvent(pointer);

    expect(pointer.defaultPrevented).toBe(false);
  });

  it("dispose removes both press guards", () => {
    const listbox = document.createElement("div");
    const option = document.createElement("button");
    listbox.append(option);
    document.body.append(listbox);
    const binding = bindPressKeepsFocus(listbox);
    binding.dispose();

    const pointer = new MouseEvent("pointerdown", { bubbles: true, cancelable: true });
    const mouse = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    option.dispatchEvent(pointer);
    option.dispatchEvent(mouse);

    expect(pointer.defaultPrevented).toBe(false);
    expect(mouse.defaultPrevented).toBe(false);
  });
});
