<script module lang="ts">
  // @stable — follows semver.
  import type { GaugeValueFormat, GaugeValueLabelDetails, PrimitiveProgressOptions } from "@bevelo/core";
  import type { Snippet } from "svelte";
  import type { PrimitiveProps } from "./props.js";
  import type { GaugePartState } from "./gauge-context.js";

  /** What `ProgressValue`'s and `ProgressIndicator`'s snippets receive. */
  export type ProgressPartState = GaugePartState;

  /** Props for `Progress`. */
  export interface ProgressProps
    extends PrimitiveProps<
      PrimitiveProgressOptions,
      {
        /** Number formatting options or a formatter for the default value text. */
        format?: GaugeValueFormat;
        /** Locale for `format`'s number formatting. */
        locale?: string;
        /** The accessible and displayed value text, from the value and its details. */
        getValueLabel?: (value: number, details: GaugeValueLabelDetails) => string;
        /** The parts, placed by the host; the root then renders only these. */
        children?: Snippet;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Progress` on the headless path: the primitive owns
  // the range, the clamp and the ARIA; Svelte owns the elements: label, then
  // track with the bar inside it, then the readout. With children the root
  // renders only them, and `ProgressLabel`, `ProgressTrack`,
  // `ProgressIndicator` and `ProgressValue` place the pieces.
  import { progressPrimitive } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import { resolveGaugeText, setGauge } from "./gauge-context.js";

  let { format, locale, getValueLabel, children, ...rest }: ProgressProps = $props();

  const split = $derived(splitOptions(progressPrimitive, rest));
  const valueText = $derived(
    resolveGaugeText(split.options.value, {
      min: split.options.min,
      max: split.options.max,
      valueText: split.options.valueText,
      format,
      locale,
      getValueLabel,
    }),
  );
  const _uid = $props.id();
  const handle = usePrimitive(
    progressPrimitive,
    () => (valueText === undefined ? split.options : { ...split.options, valueText }),
    _uid,
  );

  const root = $derived(handle.part("root"));
  const labelPart = $derived(handle.part("label"));
  const track = $derived(handle.part("track"));
  const bar = $derived(handle.part("bar"));
  const valuePart = $derived(handle.part("value"));
  const state = $derived(
    handle.state as { label?: string; shown: string; min: number; max: number; percent: number | undefined },
  );
  const partState = $derived.by((): GaugePartState => {
    const value = split.options.value;
    return {
      value,
      min: state.min,
      max: state.max,
      percent: state.percent,
      text: state.shown,
      status: value === undefined ? "indeterminate" : value >= state.max ? "complete" : "progress",
    };
  });
  setGauge({
    handle,
    get state() {
      return partState;
    },
  });
</script>

{#if root}
  {#if children}<svelte:element this={root.tag} {...partProps(root, split.attrs)}>{@render children()}</svelte:element>{:else}<svelte:element this={root.tag} {...partProps(root, split.attrs)}>{#if labelPart}<svelte:element this={labelPart.tag} {...partProps(labelPart)}>{state.label ?? ""}</svelte:element>{/if}{#if track}<svelte:element this={track.tag} {...partProps(track)}>{#if bar}<svelte:element this={bar.tag} {...partProps(bar)}></svelte:element>{/if}</svelte:element>{/if}{#if valuePart}<svelte:element this={valuePart.tag} {...partProps(valuePart)}>{state.shown ?? ""}</svelte:element>{/if}</svelte:element>{/if}
{/if}
