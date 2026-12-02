// What the Solid carousel offers beyond the primitive's options: the
// controller, playing control and reports, the settled-page report and the
// controls' content.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { Schedule } from "@bevelo/core";
import { Carousel, createCarouselController } from "../src/carousel";

let dispose: (() => void) | undefined;
/** A schedule that never fires on its own, so autoplay stays still unless a test says so. */
const idle: Schedule = () => ({ cancel: () => {} });

function view(node: () => JSX.Element): HTMLDivElement {
  const container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

const slides = () => [<div>One</div>, <div>Two</div>, <div>Three</div>];

describe("solid carousel capabilities", () => {
  it("capability(carousel.controller) moves by page and plays or pauses through the controller", () => {
    const changes: number[] = [];
    const controller = createCarouselController();
    view(() => (
      <Carousel
        reducedMotion={false}
        autoplayMs={1000}
        schedule={idle}
        controller={controller}
        onChange={(index) => changes.push(index)}
      >
        {slides()}
      </Carousel>
    ));
    controller.setPage(3);
    controller.previous();
    controller.next();
    expect(controller.index()).toBe(2);
    expect(changes).toEqual([2, 1, 2]);
    controller.pause();
    expect(controller.isPlaying()).toBe(false);
    controller.play();
    expect(controller.isPlaying()).toBe(true);
  });

  it("capability(carousel.playing) holds autoplay from playing and reports each start and stop with its reason", () => {
    const reports: unknown[][] = [];
    const [playing, setPlaying] = createSignal(false);
    const controller = createCarouselController();
    view(() => (
      <Carousel
        reducedMotion={false}
        schedule={idle}
        playing={playing()}
        controller={controller}
        onPlayingChange={(...args) => reports.push(args)}
      >
        {slides()}
      </Carousel>
    ));
    expect(controller.isPlaying()).toBe(false);
    setPlaying(true);
    expect(controller.isPlaying()).toBe(true);
    setPlaying(false);
    expect(reports).toEqual([
      [true, { reason: "manual" }],
      [false, { reason: "manual" }],
    ]);
  });

  it("capability(carousel.pageChangeComplete) reports the 1-based page once the slide comes to rest", () => {
    const pages: number[] = [];
    const controller = createCarouselController();
    view(() => (
      <Carousel reducedMotion controller={controller} onPageChangeComplete={(page) => pages.push(page)}>
        {slides()}
      </Carousel>
    ));
    controller.next();
    expect(pages).toEqual([2]);
  });

  it("capability(carousel.parts) renders the arrows and the play toggle from props", () => {
    const host = view(() => (
      <Carousel
        reducedMotion={false}
        autoplayMs={1000}
        schedule={idle}
        previousIcon={<span class="prev">‹</span>}
        nextIcon={<span class="next">›</span>}
        autoplayLabel={({ playing }) => (playing ? "Stop" : "Go")}
      >
        {slides()}
      </Carousel>
    ));
    expect(host.querySelector('[data-part="previous"] .prev')).not.toBeNull();
    const toggle = host.querySelector<HTMLElement>('[data-part="autoplay"]')!;
    expect(toggle.textContent).toBe("Stop");
    toggle.click();
    expect(toggle.textContent).toBe("Go");
  });
});
