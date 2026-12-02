<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type {
    CarouselControllerMethods,
    Child,
    PrimitiveCarouselApi,
    PrimitiveCarouselOptions,
    Schedule,
  } from "@bevelo/core";
  import type { Scheduler } from "@bevelo/motion";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Carousel`. `index` is bindable. */
  export interface CarouselProps
    extends PrimitiveProps<
      PrimitiveCarouselOptions,
      {
        /** One description per slide; their count is the slide count unless `slideCount` says otherwise. */
        children?: readonly Child[] | undefined;
        /** Renders a slide's content from its position; wins over `children`. */
        slide?: Snippet<[number]> | undefined;
        /** The previous button's content; a chevron when left out. */
        previousIcon?: string | Snippet | undefined;
        /** The next button's content; a chevron when left out. */
        nextIcon?: string | Snippet | undefined;
        /** The previous button's name. */
        previousLabel?: string | undefined;
        /** The next button's name. */
        nextLabel?: string | undefined;
        /** The autoplay button's text while paused. */
        playLabel?: string | undefined;
        /** The autoplay button's text while playing. */
        pauseLabel?: string | undefined;
        /** Frame clock for the slide animation. */
        scheduler?: Scheduler | undefined;
        /** Timer for the autoplay interval. */
        schedule?: Schedule | undefined;
        /** Controlled autoplay: false holds the manual pause, true releases it. */
        playing?: boolean | undefined;
        /** Whether autoplay starts running; false starts it paused. */
        defaultPlaying?: boolean | undefined;
        /** Autoplay started or stopped, with the pause reason that changed. */
        onPlayingChange?: ((playing: boolean, details: { readonly reason: string }) => void) | undefined;
        /** A slide animation came to rest on this page, counted from 1. */
        onPageChangeComplete?: ((page: number) => void) | undefined;
      },
      HTMLDivElement
    > {}

  /** The primitive's api plus pages counted from 1 and play/pause, returned by `api()`. */
  export type CarouselApi = PrimitiveCarouselApi & CarouselControllerMethods;
</script>

<script lang="ts">
  // The Svelte adapter for `Carousel` on the headless path: the primitive owns
  // the slide machine, the swipe math and the autoplay clock; the motion kit
  // owns the slide animation; Svelte owns the slides. Dragging reports the
  // machine's percent directly; a snap animates to it.
  import {
    carouselAutoplayMs,
    carouselControllerMethods,
    carouselPlayingReason,
    carouselPrimitive,
    scheduleWithTimeout,
  } from "@bevelo/core";
  import { animate, createScheduler, easeOutCubic } from "@bevelo/motion";
  import { onDestroy } from "svelte";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  const SLIDE_MS = 300;
  /** No pause reasons, shared so a missing list is not a fresh array per read. */
  const NO_REASONS: readonly string[] = [];

  function prefersReducedMotionNow(): boolean {
    if (typeof globalThis.matchMedia !== "function") return false;
    return globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  let {
    index = $bindable(),
    children,
    slide,
    previousIcon,
    nextIcon,
    previousLabel = "Previous slide",
    nextLabel = "Next slide",
    playLabel = "Play",
    pauseLabel = "Pause",
    scheduler,
    schedule,
    playing,
    defaultPlaying,
    onPlayingChange,
    onPageChangeComplete,
    ...rest
  }: CarouselProps = $props();

  const autoplayMs = $derived(carouselAutoplayMs(rest.autoplayMs, playing, defaultPlaying));

  const split = $derived(splitOptions(carouselPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(carouselPrimitive, () => {
    const report = split.options.onChange;
    return {
      ...split.options,
      childCount: split.options.childCount ?? children?.length,
      reducedMotion: split.options.reducedMotion ?? prefersReducedMotionNow(),
      autoplayMs,
      index,
      onChange: (next) => {
        index = next;
        report?.(next);
      },
    };
  }, _uid);

  const machine = handle.api;

  /** The primitive's api, plus `setPage` (from 1), `play` and `pause`. */
  export function api(): CarouselApi {
    return Object.create(machine, Object.getOwnPropertyDescriptors(carouselControllerMethods(machine))) as CarouselApi;
  }

  // `playing` holds or releases the manual pause; `defaultPlaying: false`
  // starts with it held.
  if (playing === false || (playing === undefined && defaultPlaying === false)) {
    machine.setReason("manual", true);
  }
  $effect(() => {
    if (playing !== undefined) machine.setReason("manual", !playing);
  });

  const fallbackScheduler = createScheduler();
  const activeScheduler = (): Scheduler => scheduler ?? fallbackScheduler;

  interface CarouselState {
    index: number;
    count: number;
    percent: number;
    playing: boolean;
    controlPaused: boolean;
    dragging: boolean;
  }
  const machineState = $derived(handle.state as unknown as CarouselState);

  const snapshot = () => ({
    playing: (handle.state as unknown as CarouselState).playing,
    reasons: (handle.instance.get() as { reasons?: readonly string[] }).reasons ?? NO_REASONS,
  });
  let seen = snapshot();
  $effect(() => {
    handle.revision;
    const now = snapshot();
    const reason = carouselPlayingReason(seen, now);
    seen = now;
    if (reason !== undefined) onPlayingChange?.(now.playing, { reason });
  });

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
        reducedMotion: () => split.options.reducedMotion ?? prefersReducedMotionNow(),
      },
      onUpdate: (value: number) => {
        percent = value;
        machine.setPercent(value);
      },
      onComplete: () => {
        percent = target;
        machine.setPercent(target);
        onPageChangeComplete?.(target / 100 + 1);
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
    const timer = (schedule ?? scheduleWithTimeout)(() => machine.tick(), autoplayMs);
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
  const autoplayText = $derived(machineState.controlPaused ? playLabel : pauseLabel);
</script>

{#snippet chevron(direction: "previous" | "next", icon: string | Snippet | undefined)}
  {#if typeof icon === "function"}{@render icon()}{:else if icon !== undefined}{icon}{:else}<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d={direction === "previous" ? "M9.5 3.5 5 8l4.5 4.5" : "M6.5 3.5 11 8l-4.5 4.5"} /></svg>{/if}
{/snippet}

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>
    {#if viewport}
      <svelte:element this={viewport.tag} {...partProps(viewport)}>
        {#if track}
          <svelte:element this={track.tag} {...partProps(track)}>
            {#each positions as position ("slide:" + position)}
              {@const slidePart = handle.part("slide", { index: position })}
              {@const content = children?.[position]}
              {#if slidePart}<svelte:element this={slidePart.tag} {...partProps(slidePart)}>{#if slide}{@render slide(position)}{:else if content !== undefined}<Describe node={content} />{/if}</svelte:element>{/if}
            {/each}
          </svelte:element>
        {/if}
      </svelte:element>
    {/if}
    {#if previous}<svelte:element this={previous.tag} {...partProps(previous, { "aria-label": previousLabel })}>{@render chevron("previous", previousIcon)}</svelte:element>{/if}
    {#if next}<svelte:element this={next.tag} {...partProps(next, { "aria-label": nextLabel })}>{@render chevron("next", nextIcon)}</svelte:element>{/if}
    {#if autoplay}<svelte:element this={autoplay.tag} {...partProps(autoplay, { "aria-label": autoplayText })}>{autoplayText}</svelte:element>{/if}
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
