// What the Svelte carousel offers beyond the primitive's options: `api()` with
// the controller methods, playing control and reports, the settled-page
// report, and snippets for the slides and controls.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { Schedule } from "@bevelo/core";
import Carousel from "../src/carousel.svelte";
import type { CarouselApi } from "../src/carousel.svelte";
import Harness from "./carousel-capability-harness.svelte";

const apps: Array<Record<string, unknown>> = [];
/** A schedule that never fires on its own, so autoplay stays still unless a test says so. */
const idle: Schedule = () => ({ cancel: () => {} });

afterEach(async () => {
  for (const app of apps.splice(0)) {
    await unmount(app as never);
  }
  document.body.innerHTML = "";
});

function place<Exports extends Record<string, unknown>>(component: unknown, props: Record<string, unknown>): {
  readonly target: HTMLDivElement;
  readonly exports: Exports;
} {
  const target = document.createElement("div");
  document.body.append(target);
  const exports = mount(component as never, { target, props }) as Exports;
  apps.push(exports);
  flushSync();
  return { target, exports };
}

describe("svelte carousel capabilities", () => {
  it("capability(carousel.controller) moves by page and plays or pauses through api()", () => {
    const changes: number[] = [];
    const { exports } = place<{ api(): CarouselApi }>(Carousel, {
      slideCount: 3,
      reducedMotion: false,
      autoplayMs: 1000,
      schedule: idle,
      onChange: (index: number) => changes.push(index),
    });
    const api = exports.api();
    api.setPage(3);
    api.previous();
    api.next();
    flushSync();
    expect(api.index()).toBe(2);
    expect(changes).toEqual([2, 1, 2]);
    api.pause();
    expect(api.isPlaying()).toBe(false);
    api.play();
    expect(api.isPlaying()).toBe(true);
  });

  it("capability(carousel.playing) holds autoplay from playing and reports each start and stop with its reason", () => {
    const reports: unknown[][] = [];
    const { exports } = place<{ api(): CarouselApi }>(Carousel, {
      slideCount: 3,
      reducedMotion: false,
      schedule: idle,
      autoplayMs: 1000,
      defaultPlaying: false,
      onPlayingChange: (...args: unknown[]) => reports.push(args),
    });
    const api = exports.api();
    expect(api.isPlaying()).toBe(false);
    api.play();
    flushSync();
    api.pause();
    flushSync();
    expect(reports).toEqual([
      [true, { reason: "manual" }],
      [false, { reason: "manual" }],
    ]);
  });

  it("capability(carousel.pageChangeComplete) reports the 1-based page once the slide comes to rest", () => {
    const pages: number[] = [];
    const { exports } = place<{ api(): CarouselApi }>(Carousel, {
      slideCount: 3,
      reducedMotion: true,
      onPageChangeComplete: (page: number) => pages.push(page),
    });
    exports.api().next();
    flushSync();
    expect(pages).toEqual([2]);
  });

  it("capability(carousel.parts) renders the slides, arrows and play toggle from snippets and labels", () => {
    const { target } = place(Harness, {});
    expect(target.querySelector('[data-part="slide"] em')?.textContent).toBe("Slide 1");
    expect(target.querySelector('[data-part="previous"] .prev')).not.toBeNull();
    const toggle = target.querySelector<HTMLElement>('[data-part="autoplay"]')!;
    expect(toggle.textContent).toBe("Stop");
    toggle.click();
    flushSync();
    expect(toggle.textContent).toBe("Go");
  });
});
