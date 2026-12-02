// What the Vue carousel offers beyond the primitive's options: the exposed
// controller, playing control and reports, the settled-page report and slots
// for the controls' content.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { h, nextTick } from "vue";
import type { Schedule } from "@bevelo/core";
import { Carousel } from "../src/carousel";
import type { CarouselApi } from "../src/carousel";

afterEach(() => {
  document.body.innerHTML = "";
});

const slides = { default: () => [h("div", null, "One"), h("div", null, "Two"), h("div", null, "Three")] };
/** A schedule that never fires on its own, so autoplay stays still unless a test says so. */
const idle: Schedule = () => ({ cancel: () => {} });

describe("vue carousel capabilities", () => {
  it("capability(carousel.controller) moves by page and plays or pauses through the exposed api", async () => {
    const changes: number[] = [];
    const wrapper = mount(Carousel, {
      props: { reducedMotion: false, autoplayMs: 1000, schedule: idle, onChange: (index: number) => changes.push(index) },
      slots: slides,
    });
    const api = (wrapper.vm as unknown as { api: CarouselApi }).api;
    api.setPage(3);
    api.previous();
    api.next();
    await nextTick();
    expect(api.index()).toBe(2);
    expect(changes).toEqual([2, 1, 2]);
    api.pause();
    expect(api.isPlaying()).toBe(false);
    api.play();
    expect(api.isPlaying()).toBe(true);
    wrapper.unmount();
  });

  it("capability(carousel.playing) holds autoplay from playing and reports each start and stop with its reason", async () => {
    const reports: unknown[][] = [];
    const wrapper = mount(Carousel, {
      props: {
        reducedMotion: false,
        schedule: idle,
        playing: false,
        onPlayingChange: (...args: unknown[]) => reports.push(args),
      },
      slots: slides,
    });
    const api = (wrapper.vm as unknown as { api: CarouselApi }).api;
    expect(api.isPlaying()).toBe(false);
    await wrapper.setProps({ playing: true });
    await nextTick();
    expect(api.isPlaying()).toBe(true);
    await wrapper.setProps({ playing: false });
    await nextTick();
    expect(reports).toEqual([
      [true, { reason: "manual" }],
      [false, { reason: "manual" }],
    ]);
    wrapper.unmount();
  });

  it("capability(carousel.pageChangeComplete) reports the 1-based page once the slide comes to rest", async () => {
    const pages: number[] = [];
    const wrapper = mount(Carousel, {
      props: { reducedMotion: true, onPageChangeComplete: (page: number) => pages.push(page) },
      slots: slides,
    });
    (wrapper.vm as unknown as { api: CarouselApi }).api.next();
    await nextTick();
    await nextTick();
    expect(pages).toEqual([2]);
    wrapper.unmount();
  });

  it("capability(carousel.parts) renders the arrows and the play toggle from slots", async () => {
    const wrapper = mount(Carousel, {
      props: { reducedMotion: false, autoplayMs: 1000, schedule: idle },
      slots: {
        ...slides,
        previous: () => h("span", { class: "prev" }, "‹"),
        next: () => h("span", { class: "next" }, "›"),
        autoplay: ({ playing }: { playing: boolean }) => (playing ? "Stop" : "Go"),
      },
    });
    const root = wrapper.element as HTMLElement;
    expect(root.querySelector('[data-part="previous"] .prev')).not.toBeNull();
    const toggle = root.querySelector<HTMLElement>('[data-part="autoplay"]')!;
    expect(toggle.textContent).toBe("Stop");
    toggle.click();
    await nextTick();
    expect(toggle.textContent).toBe("Go");
    wrapper.unmount();
  });
});
