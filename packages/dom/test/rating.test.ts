/** @vitest-environment jsdom */
import { describe, expect, it } from "vite-plus/test";
import { ratingStarFractionForPress, ratingStarIndexForInput } from "../src/rating";

function star(index: number, width = 20): HTMLElement {
  const element = document.createElement("button");
  element.setAttribute("data-index", String(index));
  element.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width, height: 20, right: width, bottom: 20, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  return element;
}

function eventOn(target: Element, clientX = 0): MouseEvent {
  const event = new MouseEvent("click", { bubbles: true, clientX });
  target.dispatchEvent(event);
  return event;
}

describe("rating DOM input facts", () => {
  it("reads the star index from the event target's tree", () => {
    const root = document.createElement("div");
    const item = star(2);
    const glyph = document.createElement("span");
    item.append(glyph);
    root.append(item);
    document.body.append(root);
    expect(ratingStarIndexForInput(eventOn(glyph))).toBe(2);
    expect(ratingStarIndexForInput(eventOn(root))).toBeUndefined();
    root.remove();
  });

  it("measures the press fraction inside the asked star", () => {
    const item = star(2);
    document.body.append(item);
    expect(ratingStarFractionForPress(eventOn(item, 5), 2)).toBe(0.25);
    expect(ratingStarFractionForPress(eventOn(item, 15), 2)).toBe(0.75);
    expect(ratingStarFractionForPress(eventOn(item, 5), 1)).toBeUndefined();
    item.remove();
  });

  it("withholds the fraction when layout cannot measure the star", () => {
    const item = star(2, 0);
    expect(ratingStarFractionForPress(eventOn(item, 5), 2)).toBeUndefined();
  });
});
