<script module lang="ts">
  // @stable — follows semver.
  import type { GaugeValueFormat, GaugeValueLabelDetails, PrimitiveMeterOptions } from "@bevelo/core";
  import type { Snippet } from "svelte";
  import type { PrimitiveProps } from "./props.js";
  import type { GaugePartState } from "./gauge-context.js";

  /** What `MeterValue`'s and `MeterIndicator`'s snippets receive. */
  export type MeterPartState = GaugePartState;

  /** Props for `Meter`. */
  export interface MeterProps
    extends PrimitiveProps<
      PrimitiveMeterOptions,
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
  // The Svelte adapter for `Meter` on the headless path: the primitive owns the
  // range, the clamp and the ARIA; Svelte owns the elements. With children the
  // root renders only them, and `MeterLabel`, `MeterTrack`, `MeterIndicator`
  // and `MeterValue` place the pieces.
  import { meterPrimitive } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import { resolveGaugeText, setGauge } from "./gauge-context.js";

  let { format, locale, getValueLabel, children, ...rest }: MeterProps = $props();

  const split = $derived(splitOptions(meterPrimitive, rest));
  const valueText = $derived(
    resolveGaugeText(split.options.value ?? split.options.min ?? 0, {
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
    meterPrimitive,
    () => (valueText === undefined ? split.options : { ...split.options, valueText }),
    _uid,
  );
  const root = $derived(handle.part("root"));
  const labelPart = $derived(handle.part("label"));
  const track = $derived(handle.part("track"));
  const bar = $derived(handle.part("bar"));
  const state = $derived(
    handle.state as { label?: string; valueText: string; min: number; max: number; percent: number },
  );
  const partState = $derived.by(
    (): GaugePartState => ({
      value: split.options.value ?? state.min,
      min: state.min,
      max: state.max,
      percent: state.percent,
      text: state.valueText !== "" ? state.valueText : `${Math.round(state.percent)}%`,
    }),
  );
  setGauge({
    handle,
    get state() {
      return partState;
    },
  });
</script>

{#if root}
  {#if children}<svelte:element this={root.tag} {...partProps(root, split.attrs)}>{@render children()}</svelte:element>{:else}<svelte:element this={root.tag} {...partProps(root, split.attrs)}>{#if labelPart}<svelte:element this={labelPart.tag} {...partProps(labelPart)}>{state.label ?? ""}</svelte:element>{/if}{#if track}<svelte:element this={track.tag} {...partProps(track)}>{#if bar}<svelte:element this={bar.tag} {...partProps(bar)}></svelte:element>{/if}</svelte:element>{/if}</svelte:element>{/if}
{/if}
