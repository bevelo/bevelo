// What CheckboxGroup and Checkbox offer beyond their primitives' options, on
// Solid: the compound group with a select-all parent box.

import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Checkbox } from "../src/checkbox";
import { CheckboxGroup } from "../src/checkbox-group";

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

const click = (box: HTMLInputElement | undefined): void => {
  box?.click();
};

describe("capability parity: Solid compound CheckboxGroup", () => {
  it.each([
    ["capability(checkbox-group.compound) drives child boxes and a select-all parent from the group"],
    ["capability(checkbox.parent) checks, mixes and toggles every allValues box"],
  ])("%s", () => {
    const onChange = vi.fn();
    const view = document.createElement("div");
    document.body.append(view);
    dispose = render(
      () => (
        <CheckboxGroup label="Toppings" defaultValue={["a"]} allValues={["a", "b"]} name="toppings" onChange={onChange}>
          <Checkbox parent label="All" />
          <Checkbox value="a" label="A" />
          <Checkbox value="b" label="B" />
        </CheckboxGroup>
      ),
      view,
    );

    const boxes = (): HTMLInputElement[] => [...view.querySelectorAll("input[type='checkbox']")] as HTMLInputElement[];
    expect(boxes()).toHaveLength(3);
    expect(boxes().map((box) => box.checked)).toEqual([false, true, false]);
    expect(boxes()[0]?.indeterminate).toBe(true);
    expect(boxes().map((box) => box.name)).toEqual(["toppings", "toppings", "toppings"]);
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
