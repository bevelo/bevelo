<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { NumberScrubState } from "@bevelo/core";

  /** Props for `NumberInputScrubArea`. */
  export interface NumberInputScrubAreaProps {
    /** Which drag axis steps the value. Up and right step up. */
    direction?: "horizontal" | "vertical" | undefined;
    /** Pixels of travel per step. */
    pixelsPerStep?: number | undefined;
    /** The area's content; it receives `{ scrubbing, x, y }`, the pointer position a cursor follows. */
    children?: Snippet<[NumberScrubState]> | undefined;
  }
</script>

<script lang="ts">
  // A scrub area inside a `NumberInput`: pressing on it and dragging steps the
  // value through the number input's own `step`.
  import { getContext } from "svelte";
  import { bindNumberScrub } from "@bevelo/core";
  import { SCRUB_TARGET } from "./number-input-scrub.js";
  import type { ScrubTarget } from "./number-input-scrub.js";

  let { direction = "horizontal", pixelsPerStep = 8, children }: NumberInputScrubAreaProps = $props();

  const target = getContext<ScrubTarget | undefined>(SCRUB_TARGET);
  let element: HTMLDivElement | undefined = $state();
  let scrub: NumberScrubState = $state({ scrubbing: false, x: 0, y: 0 });

  $effect(() => {
    if (target === undefined || element === undefined) return;
    return bindNumberScrub(element, {
      step: (steps) => target.step(steps),
      blocked: () => target.blocked(),
      direction,
      pixelsPerStep,
      onScrub: (state) => {
        scrub = state;
      },
    });
  });
</script>

<div bind:this={element} data-slot="number-input-scrub-area">{@render children?.(scrub)}</div>
