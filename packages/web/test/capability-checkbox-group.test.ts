// What <bevelo-checkbox-group> and <bevelo-checkbox> offer beyond their
// primitives' options: the compound group with a select-all parent box.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import "../src/elements";

afterEach(() => {
  document.body.innerHTML = "";
});

const click = (box: HTMLInputElement | undefined): void => {
  box?.click();
  flush();
};

describe("capability parity: compound <bevelo-checkbox-group>", () => {
  it.each([
    ["capability(checkbox-group.compound) drives child boxes and a select-all parent from the group"],
    ["capability(checkbox.parent) checks, mixes and toggles every allValues box"],
  ])("%s", () => {
    const view = document.createElement("div");
    document.body.append(view);
    view.innerHTML = `<bevelo-checkbox-group label="Toppings" all-values="a b" name="toppings">
      <bevelo-checkbox parent label="All"></bevelo-checkbox>
      <bevelo-checkbox value="a" label="A"></bevelo-checkbox>
      <bevelo-checkbox value="b" label="B"></bevelo-checkbox>
    </bevelo-checkbox-group>`;
    const group = view.firstElementChild as HTMLElement & { defaultValue?: unknown };
    group.defaultValue = ["a"];
    flush();
    const onChange = vi.fn();
    group.addEventListener("bevelo-change", (event) => onChange((event as CustomEvent).detail));

    const boxes = (): HTMLInputElement[] => [...view.querySelectorAll("bevelo-checkbox input[type='checkbox']")] as HTMLInputElement[];
    expect(boxes()).toHaveLength(3);
    expect(boxes().map((box) => box.checked)).toEqual([false, true, false]);
    expect(boxes()[0]?.indeterminate).toBe(true);
    expect([...view.querySelectorAll("bevelo-checkbox")].map((box) => box.getAttribute("name"))).toEqual(["toppings", "toppings", "toppings"]);
    click(boxes()[2]);
    expect(onChange).toHaveBeenLastCalledWith(["a", "b"]);
    expect(boxes().map((box) => box.checked)).toEqual([true, true, true]);
    expect(boxes()[0]?.indeterminate).toBe(false);
    click(boxes()[0]);
    expect(onChange).toHaveBeenLastCalledWith([]);
    expect(boxes().map((box) => box.checked)).toEqual([false, false, false]);
    click(boxes()[0]);
    expect(onChange).toHaveBeenLastCalledWith(["a", "b"]);

  });
});
