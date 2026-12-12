/** @vitest-environment jsdom */
import { describe, expect, it } from "vite-plus/test";

import { bindSelection } from "../src/bindings/selection";

function rows(): { readonly scope: HTMLElement; readonly row: HTMLElement; readonly control: HTMLButtonElement } {
  const scope = document.createElement("div");
  const row = document.createElement("div");
  row.dataset.value = "row-1";
  const control = document.createElement("button");
  control.type = "button";
  control.dataset.treeToggle = "";
  row.append(control, document.createTextNode("row"));
  scope.append(row);
  document.body.append(scope);
  return { scope, row, control };
}

function click(target: Element, init: MouseEventInit = {}): void {
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
}

describe("bindSelection", () => {
  it("ignores presses on nested controls matching the ignore selector", () => {
    const { scope, row, control } = rows();
    const binding = bindSelection(scope, { itemSelector: "[data-value]", ignore: "[data-tree-toggle]" });

    click(control);
    expect(binding.selection().ids).toEqual([]);
    expect(row.getAttribute("aria-selected")).toBe("false");

    click(row);
    expect(binding.selection().ids).toEqual(["row-1"]);
    expect(row.getAttribute("aria-selected")).toBe("true");
    binding.release();
  });
});
