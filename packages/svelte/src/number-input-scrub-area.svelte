<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";

  /** Props for `NumberInputScrubArea`. */
  export interface NumberInputScrubAreaProps {
    /** Which way to drag: right and up increase. Horizontal by default. */
    orientation?: "horizontal" | "vertical" | undefined;
    /** How far the pointer moves for one step, in CSS pixels. 2 by default. */
    pixelsPerStep?: number | undefined;
    /** Connects a scrub area outside the number input: its `api()`. Inside it, it connects on its own. */
    controller?: { scrub(event: PointerEvent, area: HTMLElement): void } | undefined;
    /** The area's content; it receives the part's state, like `scrubbing`. */
    children?: Snippet<[Record<string, unknown>]> | undefined;
    class?: string | undefined;
  }
</script>

<script lang="ts">
  // Drag across it to change the value. Inside a `NumberInput` it renders the
  // primitive's scrub area; outside, it starts scrubs through `controller`.
  import { getContext } from "svelte";
  import { partProps } from "./headless.svelte.js";
  import { SCRUB_TARGET } from "./number-input-scrub.js";
  import type { ScrubTarget } from "./number-input-scrub.js";

  let { orientation, pixelsPerStep, controller, children, ...attrs }: NumberInputScrubAreaProps = $props();

  const target = getContext<ScrubTarget | undefined>(SCRUB_TARGET);
  const area = $derived(target?.part("scrub-area"));
  const own = $derived({
    ...attrs,
    ...(orientation === undefined ? {} : { "data-orientation": orientation }),
    ...(pixelsPerStep === undefined ? {} : { "data-pixels-per-step": pixelsPerStep }),
  });
  let element: HTMLElement | undefined = $state();
  const press = (event: PointerEvent): void => {
    if (controller !== undefined && element !== undefined) {
      controller.scrub(event, element);
    }
  };
</script>

{#if area}
  <svelte:element this={area.tag} {...partProps(area, own)}>{@render children?.((area.state ?? {}) as Record<string, unknown>)}</svelte:element>
{:else}
  <span
    bind:this={element}
    data-orientation="horizontal"
    {...own}
    data-part="scrub-area"
    data-slot="number-input-scrub-area"
    style="touch-action:none;user-select:none;-webkit-user-select:none"
    onpointerdown={press}>{@render children?.({})}</span>
{/if}
