// Eighteenth composition proof: an irregular kanban-like card field with no
// primitive. Geometry, not reading order, decides arrow movement.

import { bindSpatialFocus } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";

function rect(x: number, y: number, width = 40, height = 20): DOMRect {
  return { x, y, left: x, top: y, width, height, right: x + width, bottom: y + height, toJSON: () => ({}) } as DOMRect;
}

function renderField() {
  const container = document.createElement("div");
  document.body.append(container);
  const positions = [
    ["a", 0, 0],
    ["b", 100, 10],
    ["c", 20, 100],
    ["d", 120, 120],
  ] as const;
  const cards = new Map<string, HTMLElement>();
  for (const [key, x, y] of positions) {
    const card = document.createElement("button");
    card.dataset["key"] = key;
    card.textContent = key;
    card.getBoundingClientRect = () => rect(x, y);
    container.append(card);
    cards.set(key, card);
  }
  const spatial = bindSpatialFocus(container, { itemSelector: "button" });
  return { container, cards, spatial };
}

function key(target: Element, keyName: string) {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: keyName, bubbles: true, cancelable: true }));
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("spatial-focus composition", () => {
  it("starts with one tab stop and arrows move to the nearest item in that direction", () => {
    const { container, cards } = renderField();
    expect([...container.querySelectorAll("button")].map((card) => card.tabIndex)).toEqual([0, -1, -1, -1]);
    cards.get("a")?.focus();
    key(container, "ArrowRight");
    expect(document.activeElement).toBe(cards.get("b"));
    key(container, "ArrowDown");
    expect(document.activeElement).toBe(cards.get("d"));
  });

  it("diagonal reading-order neighbors lose to geometric direction", () => {
    const { container, cards } = renderField();
    cards.get("a")?.focus();
    key(container, "ArrowDown");
    expect(document.activeElement).toBe(cards.get("c"));
  });

  it("pointer focus claims the tab stop and disabled items are skipped", () => {
    const { container, cards, spatial } = renderField();
    cards.get("c")?.setAttribute("aria-disabled", "true");
    cards.get("b")?.focus();
    expect(cards.get("b")?.tabIndex).toBe(0);
    expect(cards.get("a")?.tabIndex).toBe(-1);
    spatial.refresh();
    key(container, "ArrowDown");
    expect(document.activeElement).toBe(cards.get("d"));
  });
});
