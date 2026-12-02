// What <bevelo-carousel> offers beyond the primitive's options: the controller
// methods on its `api`, playing control and reports, the settled-page report
// and slotted control content.

import { flush } from "@bevelo/core";
import type { Schedule } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import "../src/elements";

/** A schedule that never fires on its own, so autoplay stays still unless a test says so. */
const idle: Schedule = () => ({ cancel: () => {} });

afterEach(() => {
  document.body.innerHTML = "";
});

function place(configure: (element: HTMLElementTagNameMap["bevelo-carousel"]) => void) {
  const element = document.createElement("bevelo-carousel");
  element.schedule = idle;
  for (const text of ["One", "Two", "Three"]) {
    const slide = document.createElement("div");
    slide.textContent = text;
    element.append(slide);
  }
  configure(element);
  document.body.append(element);
  flush();
  return element;
}

describe("web carousel capabilities", () => {
  it("capability(carousel.controller) moves by page and plays or pauses through the element's api", () => {
    const changes: number[] = [];
    const element = place((el) => {
      el.reducedMotion = false;
      el.autoplayMs = 1000;
      el.addEventListener("bevelo-change", (event) => changes.push((event as CustomEvent<number>).detail));
    });
    element.api.setPage(3);
    element.api.previous();
    element.api.next();
    flush();
    expect(element.api.index()).toBe(2);
    expect(changes).toEqual([2, 1, 2]);
    element.api.pause();
    expect(element.api.isPlaying()).toBe(false);
    element.api.play();
    expect(element.api.isPlaying()).toBe(true);
  });

  it("capability(carousel.playing) holds autoplay from playing and reports each start and stop with its reason", () => {
    const reports: unknown[] = [];
    const element = place((el) => {
      el.reducedMotion = false;
      el.playing = false;
      el.addEventListener("bevelo-playing-change", (event) => reports.push((event as CustomEvent).detail));
    });
    expect(element.api.isPlaying()).toBe(false);
    element.playing = true;
    flush();
    expect(element.api.isPlaying()).toBe(true);
    element.playing = false;
    flush();
    expect(reports).toEqual([
      [true, { reason: "manual" }],
      [false, { reason: "manual" }],
    ]);
  });

  it("capability(carousel.pageChangeComplete) reports the 1-based page once the slide comes to rest", () => {
    const pages: number[] = [];
    const element = place((el) => {
      el.reducedMotion = true;
      el.addEventListener("bevelo-page-change-complete", (event) => pages.push((event as CustomEvent<number>).detail));
    });
    element.api.next();
    flush();
    expect(pages).toEqual([2]);
  });

  it("capability(carousel.parts) places slotted arrows and play/pause content in the controls", () => {
    const element = place((el) => {
      el.reducedMotion = false;
      el.autoplayMs = 1000;
      for (const [slot, text] of [["previous", "‹"], ["play", "Go"], ["pause", "Stop"]] as const) {
        const node = document.createElement("span");
        node.slot = slot;
        node.textContent = text;
        el.append(node);
      }
    });
    expect(element.querySelector('[data-part="previous"]')?.textContent).toBe("‹");
    const toggle = element.querySelector<HTMLElement>('[data-part="autoplay"]')!;
    expect(toggle.textContent).toBe("Stop");
    toggle.click();
    flush();
    expect(toggle.textContent).toBe("Go");
    expect(element.querySelectorAll('[data-part="slide"]')).toHaveLength(3);
  });
});
