/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vite-plus/test";
import { createScrollAreaChannel } from "../src/scroll-area";

function sized(element: HTMLElement, values: Record<string, number>): void {
  for (const [name, value] of Object.entries(values)) {
    Object.defineProperty(element, name, { value, configurable: true, writable: true });
  }
}

describe("createScrollAreaChannel", () => {
  it("reads measurements and writes scroll offsets through the adapter elements", () => {
    const viewport = document.createElement("div");
    sized(viewport, {
      clientWidth: 300,
      clientHeight: 200,
      scrollWidth: 900,
      scrollHeight: 800,
      scrollLeft: 20,
      scrollTop: 40,
    });
    const channel = createScrollAreaChannel({
      viewport: () => viewport,
      track: () => null,
      thumb: () => null,
    });

    expect(channel.read()).toEqual({
      x: 20,
      y: 40,
      clientWidth: 300,
      clientHeight: 200,
      scrollWidth: 900,
      scrollHeight: 800,
    });
    channel.scroll("x", 120);
    channel.scroll("y", 240);
    expect(viewport.scrollLeft).toBe(120);
    expect(viewport.scrollTop).toBe(240);
  });

  it("measures tracks and owns focus and pointer capture on thumbs", () => {
    const track = document.createElement("div");
    sized(track, { clientWidth: 160, clientHeight: 320 });
    const thumb = document.createElement("div");
    thumb.tabIndex = 0;
    const capture = vi.fn();
    const release = vi.fn();
    Object.defineProperties(thumb, {
      setPointerCapture: { value: capture, configurable: true },
      releasePointerCapture: { value: release, configurable: true },
    });
    document.body.append(thumb);
    const channel = createScrollAreaChannel({
      viewport: () => null,
      track: () => track,
      thumb: () => thumb,
    });

    expect(channel.trackLength("y")).toBe(320);
    expect(channel.trackLength("x")).toBe(160);
    channel.focusThumb("y");
    expect(document.activeElement).toBe(thumb);
    channel.captureThumb("y", 7);
    channel.releaseThumb("y", 7);
    expect(capture).toHaveBeenCalledWith(7);
    expect(release).toHaveBeenCalledWith(7);
    thumb.remove();
  });

  it("reports zeroes while the framework has not produced elements", () => {
    const channel = createScrollAreaChannel({
      viewport: () => null,
      track: () => null,
      thumb: () => null,
    });
    expect(channel.read()).toEqual({
      x: 0,
      y: 0,
      clientWidth: 0,
      clientHeight: 0,
      scrollWidth: 0,
      scrollHeight: 0,
    });
    expect(channel.trackLength("y")).toBe(0);
    expect(() => {
      channel.scroll("y", 100);
      channel.focusThumb("y");
      channel.captureThumb("y", 1);
      channel.releaseThumb("y", 1);
    }).not.toThrow();
  });
});
