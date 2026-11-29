// Fifth composition proof: a calendar grid with no primitive behind it. The
// engine (engines/grid) was public but had no DOM wiring at all — bindGridFocus
// is the slice that turns it into a composable behavior.

import { bindGridFocus, bindTypeahead } from "@ui-kit/core";
import { afterEach, describe, expect, it } from "vite-plus/test";

function press(target: Element, key: string, init: KeyboardEventInit = {}): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));
}

function renderGrid(days: number, _columns: number): HTMLElement {
  const root = document.createElement("div");
  for (let day = 1; day <= days; day += 1) {
    const cell = document.createElement("div");
    cell.setAttribute("role", "gridcell");
    cell.textContent = `day-${day}`;
    root.append(cell);
  }
  document.body.append(root);
  return root;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("grid focus composition", () => {
  it("arrows move by one column horizontally and one row vertically", () => {
    const root = renderGrid(28, 7);
    const binding = bindGridFocus(root, { cellSelector: "[role=gridcell]", columns: () => 7 });
    (root.children[0] as HTMLElement).focus();
    press(root.children[0] as Element, "ArrowRight");
    expect(document.activeElement?.textContent).toBe("day-2");
    press(document.activeElement as Element, "ArrowDown");
    expect(document.activeElement?.textContent).toBe("day-9");
    press(document.activeElement as Element, "ArrowUp");
    expect(document.activeElement?.textContent).toBe("day-2");
    press(document.activeElement as Element, "ArrowLeft");
    expect(document.activeElement?.textContent).toBe("day-1");
    binding.dispose();
  });

  it("exactly one cell carries the tab stop and it follows the focus", () => {
    const root = renderGrid(28, 7);
    bindGridFocus(root, { cellSelector: "[role=gridcell]", columns: () => 7 });
    const zeroes = [...root.children].filter((cell) => (cell as HTMLElement).tabIndex === 0);
    expect(zeroes).toHaveLength(1);
    (root.children[10] as HTMLElement).focus();
    press(root.children[10] as Element, "ArrowRight");
    const after = [...root.children].filter((cell) => (cell as HTMLElement).tabIndex === 0);
    expect(after).toHaveLength(1);
    expect(after[0]?.textContent).toBe("day-12");
  });

  it("movement keys are consumed at a clamped edge so the page does not scroll", () => {
    const root = renderGrid(28, 7);
    bindGridFocus(root, { cellSelector: "[role=gridcell]", columns: () => 7 });
    (root.children[0] as HTMLElement).focus();
    const event = new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true });
    root.children[0]?.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement?.textContent).toBe("day-1");
  });

  it("rtl flips the horizontal arrows", () => {
    const root = renderGrid(28, 7);
    root.setAttribute("dir", "rtl");
    bindGridFocus(root, { cellSelector: "[role=gridcell]", columns: () => 7 });
    (root.children[0] as HTMLElement).focus();
    press(root.children[0] as Element, "ArrowRight");
    expect(document.activeElement?.textContent).toBe("day-1");
    press(document.activeElement as Element, "ArrowLeft");
    expect(document.activeElement?.textContent).toBe("day-2");
  });

  it("disabled cells are passed over", () => {
    const root = renderGrid(28, 7);
    (root.children[1] as HTMLElement).setAttribute("aria-disabled", "true");
    bindGridFocus(root, { cellSelector: "[role=gridcell]", columns: () => 7 });
    (root.children[0] as HTMLElement).focus();
    press(root.children[0] as Element, "ArrowRight");
    expect(document.activeElement?.textContent).toBe("day-3");
  });

  it("typeahead still composes on top: typing jumps focus through the grid", () => {
    const root = renderGrid(28, 7);
    for (const [index, cell] of [...root.children].entries()) cell.textContent = `${index + 1}`;
    bindGridFocus(root, { cellSelector: "[role=gridcell]", columns: () => 7 });
    bindTypeahead(root, { itemSelector: "[role=gridcell]" });
    (root.children[0] as HTMLElement).focus();
    press(root.children[0] as Element, "2");
    press(document.activeElement as Element, "1");
    // The two-digit buffer lands on cell 21, and the grid binding's focusin
    // tracking makes it the tab stop — again through focus alone, with neither
    // behavior aware of the other.
    expect(document.activeElement?.textContent).toBe("21");
    expect((document.activeElement as HTMLElement).tabIndex).toBe(0);
  });
});
