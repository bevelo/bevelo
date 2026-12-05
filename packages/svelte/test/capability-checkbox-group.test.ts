// What CheckboxGroup and Checkbox offer beyond their primitives' options, on
// Svelte: the compound group with a select-all parent box.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import Harness from "./checkbox-group-compound-harness.svelte";

const apps: Array<Record<string, unknown>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});

const click = (box: HTMLInputElement | undefined): void => {
  box?.click();
  flushSync();
};

describe("capability parity: Svelte compound CheckboxGroup", () => {
  it.each([
    ["capability(checkbox-group.compound) drives child boxes and a select-all parent from the group"],
    ["capability(checkbox.parent) checks, mixes and toggles every allValues box"],
  ])("%s", () => {
    const onChange = vi.fn();
    const view = document.createElement("div");
    document.body.append(view);
    apps.push(mount(Harness, { target: view, props: { onChange } }) as never);
    flushSync();

    const boxes = (): HTMLInputElement[] => [...view.querySelectorAll("input[type='checkbox']")] as HTMLInputElement[];
    expect(boxes()).toHaveLength(3);
    expect(boxes().map((box) => box.checked)).toEqual([false, true, false]);
    expect(boxes()[0]?.indeterminate).toBe(true);
    expect(boxes().map((box) => box.name)).toEqual(["toppings", "toppings", "toppings"]);
    click(boxes()[2]);
    expect(onChange).toHaveBeenLastCalledWith(["a", "b"], expect.objectContaining({ reason: expect.any(String) }));
    expect(boxes().map((box) => box.checked)).toEqual([true, true, true]);
    expect(boxes()[0]?.indeterminate).toBe(false);
    click(boxes()[0]);
    expect(onChange).toHaveBeenLastCalledWith([], expect.objectContaining({ reason: expect.any(String) }));
    expect(boxes().map((box) => box.checked)).toEqual([false, false, false]);
    click(boxes()[0]);
    expect(onChange).toHaveBeenLastCalledWith(["a", "b"], expect.objectContaining({ reason: expect.any(String) }));

  });
});
