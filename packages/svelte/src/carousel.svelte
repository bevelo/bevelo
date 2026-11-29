<script lang="ts">
  // The Svelte adapter for `Carousel` on the headless path: the primitive owns
  // the slide machine, the swipe math and the autoplay clock; the motion kit
  // owns the slide animation; Svelte owns the slides. Dragging reports the
  // machine's percent directly; a snap animates to it.
  import { carouselPrimitive, scheduleWithTimeout } from "@ui-kit/core";
  import type { Schedule } from "@ui-kit/core";
  import { animate, createScheduler, easeOutCubic } from "@ui-kit/motion";
  import type { Scheduler } from "@ui-kit/motion";
  import { carouselViewportExtent, carouselCaptureRegion, carouselReleaseRegion, inputMovementStaysWithin } from "@ui-kit/dom";
  import { onDestroy } from "svelte";
  import { usePrimitive, partProps } from "./headless.svelte";

  const SLIDE_MS = 300;

  function prefersReducedMotionNow(): boolean {
    if (typeof globalThis.matchMedia !== "function") return false;
    return globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  let {
    slideCount = undefined, index = undefined, defaultIndex = undefined,
    loop = undefined, orientation = undefined, swipe = undefined, label = undefined,
    autoplayMs = undefined, reducedMotion = undefined, scheduler = undefined,
    schedule = undefined, id = undefined, childCount = 0,
    onchange = undefined, onindexchange = undefined,
    onChange = undefined, onIndexChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const handle = usePrimitive(carouselPrimitive, () => ({
    slideCount,
    childCount: childCount as number,
    index, defaultIndex, loop, orientation, swipe, label, autoplayMs,
    reducedMotion: reducedMotion ?? prefersReducedMotionNow(),
    onChange: onChange ?? onchange,
    onIndexChange: onIndexChange ?? onindexchange,
    measureViewport: carouselViewportExtent,
    captureRegion: carouselCaptureRegion,
    releaseRegion: carouselReleaseRegion,
    movementWithinRegion: (input: unknown) => inputMovementStaysWithin(input, '[data-part="region"]'),
  } as never));

  const api = handle.api as {
    setPercent(percent: number): void;
    tick(): void;
  };

  const fallbackScheduler = createScheduler();
  const activeScheduler = (): Scheduler => (scheduler as Scheduler | undefined) ?? fallbackScheduler;

  interface CarouselState {
    index: number;
    count: number;
    percent: number;
    playing: boolean;
    controlPaused: boolean;
    dragging: boolean;
  }
  const machineState = $derived(handle.state as unknown as CarouselState);

  let percent = 0;
  let stopAnimation: (() => void) | null = null;

  // The slide animation: a drag reports the machine's percent directly, a
  // snap animates to it. Reduced motion lands on the target immediately.
  $effect(() => {
    handle.revision;
    const now = machineState;
    if (now.dragging) {
      percent = now.percent;
      return;
    }
    const target = now.index * 100;
    if (percent === target) {
      return;
    }
    const from = percent;
    const animation = animate({
      from,
      to: target,
      easing: easeOutCubic,
      durationMs: SLIDE_MS,
      driver: {
        scheduler: activeScheduler(),
        reducedMotion: () => (reducedMotion as boolean | undefined) ?? prefersReducedMotionNow(),
      },
      onUpdate: (value: number) => {
        percent = value;
        api.setPercent(value);
      },
      onComplete: () => {
        percent = target;
        api.setPercent(target);
      },
    });
    stopAnimation = () => animation.stop();
    return () => {
      animation.stop();
    };
  });

  onDestroy(() => {
    stopAnimation?.();
  });

  // Autoplay: one scheduled tick per interval while playing.
  $effect(() => {
    handle.revision;
    const now = machineState;
    if (!now.playing || now.count <= 1) {
      return;
    }
    const timer = ((schedule as Schedule | undefined) ?? scheduleWithTimeout)(() => api.tick(), autoplayMs as number);
    return () => timer.cancel();
  });

  const root = $derived(handle.part("root"));
  const viewport = $derived(handle.part("viewport"));
  const track = $derived(handle.part("track"));
  const previous = $derived(handle.part("previous"));
  const next = $derived(handle.part("next"));
  const autoplay = $derived(handle.part("autoplay"));
  const dots = $derived(handle.part("dots"));
  const progress = $derived(handle.part("progress"));
  const positions = $derived(Array.from({ length: machineState.count ?? 0 }, (_, i) => i));
</script>

{#snippet chevron(direction: "previous" | "next")}
  <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d={direction === "previous" ? "M9.5 3.5 5 8l4.5 4.5" : "M6.5 3.5 11 8l-4.5 4.5"} /></svg>
{/snippet}

{#if root}
  <svelte:element this={root.tag} {...partProps(root, { ...rest, ...(id !== undefined ? { id } : {}) })}>
    {#if viewport}
      <svelte:element this={viewport.tag} {...partProps(viewport)}>
        {#if track}
          <svelte:element this={track.tag} {...partProps(track)}>
            {#each positions as position ("slide:" + position)}
              {@const slide = handle.part("slide", { index: position })}
              {#if slide}<svelte:element this={slide.tag} {...partProps(slide)}></svelte:element>{/if}
            {/each}
          </svelte:element>
        {/if}
      </svelte:element>
    {/if}
    {#if previous}<svelte:element this={previous.tag} {...partProps(previous)}>{@render chevron("previous")}</svelte:element>{/if}
    {#if next}<svelte:element this={next.tag} {...partProps(next)}>{@render chevron("next")}</svelte:element>{/if}
    {#if autoplay}<svelte:element this={autoplay.tag} {...partProps(autoplay)}>{machineState.controlPaused ? "Play" : "Pause"}</svelte:element>{/if}
    {#if dots}
      <svelte:element this={dots.tag} {...partProps(dots)}>
        {#each positions as position ("dot:" + position)}
          {@const dot = handle.part("dot", { index: position })}
          {#if dot}<svelte:element this={dot.tag} {...partProps(dot)}></svelte:element>{/if}
        {/each}
      </svelte:element>
    {/if}
    {#if progress}<svelte:element this={progress.tag} {...partProps(progress)}></svelte:element>{/if}
  </svelte:element>
{/if}
