/** @vitest-environment jsdom */
import { describe, expect, it } from "vite-plus/test";
import { createWaterfallChannel } from "../src/waterfall";

describe("createWaterfallChannel", () => {
  it("reads the scroller lazily", () => {
    const element = document.createElement("div");
    Object.defineProperties(element, {
      scrollTop: { value: 30, configurable: true, writable: true },
      clientHeight: { value: 120, configurable: true },
    });
    const channel = createWaterfallChannel(() => element);
    expect(channel.read()).toEqual({ scrollTop: 30, viewportHeight: 120 });
    element.scrollTop = 80;
    expect(channel.read()).toEqual({ scrollTop: 80, viewportHeight: 120 });
  });

  it("reports zeroes before the element exists", () => {
    expect(createWaterfallChannel(() => null).read()).toEqual({ scrollTop: 0, viewportHeight: 0 });
  });
});
