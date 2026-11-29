/** @vitest-environment jsdom */
import { describe, expect, it } from "vite-plus/test";
import { directionOfKeyEvent } from "../src/direction";

function eventIn(target: Element): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true });
  target.dispatchEvent(event);
  return event;
}

describe("directionOfKeyEvent", () => {
  it("reads computed direction at event time", () => {
    const root = document.createElement("div");
    root.style.direction = "rtl";
    const button = document.createElement("button");
    root.append(button);
    document.body.append(root);
    expect(directionOfKeyEvent(eventIn(button))).toBe("rtl");
    root.style.direction = "ltr";
    expect(directionOfKeyEvent(eventIn(button))).toBe("ltr");
    root.remove();
  });

  it("falls back to the nearest dir attribute", () => {
    const root = document.createElement("div");
    root.setAttribute("dir", "rtl");
    const button = document.createElement("button");
    root.append(button);
    expect(directionOfKeyEvent(eventIn(button))).toBe("rtl");
  });

  it("defaults to ltr for a non-element input", () => {
    expect(directionOfKeyEvent({})).toBe("ltr");
  });
});
