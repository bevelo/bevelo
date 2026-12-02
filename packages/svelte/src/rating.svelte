<script module lang="ts">
  import type { Snippet } from "svelte";
  import type { PrimitiveRatingOptions, RatingStarState } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** One star, as the `star` snippet receives it. */
  export interface RatingStarView {
    readonly index: number;
    readonly value: number;
    readonly state: RatingStarState;
    readonly highlighted: boolean;
  }

  /** Props for `Rating`. `value` is bindable. */
  export interface RatingProps
    extends PrimitiveProps<
      PrimitiveRatingOptions,
      {
        /** Each star's content: a glyph or a snippet. */
        star?: string | Snippet<[RatingStarView]> | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Rating` on the headless path: the primitive owns
  // the half-star machine; the probes (`starIndexForInput`/`starFractionForPress`)
  // are injected from @bevelo/dom; Svelte owns the stars. Read-only stars swap
  // to spans — same part, an element that cannot be activated.
  import { ratingPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import HiddenInput from "./hidden-input.svelte";

  let { value = $bindable(), star = "★", ...rest }: RatingProps = $props();

  const split = $derived(splitOptions(ratingPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(ratingPrimitive, () => {
    const report = split.options.onChange ?? split.options.onValueChange;
    return {
      ...split.options,
      value: value ?? 0,
      max: split.options.max ?? 5,
      readOnly: split.options.readOnly === true,
      disabled: split.options.disabled === true,
      allowHalf: split.options.allowHalf === true,
      label: split.options.label ?? "Rating",
      name: split.options.name ?? "",
      onChange: (next: number) => {
        value = next;
        report?.(next);
      },
      onValueChange: undefined,
    };
  }, _uid);

  const root = $derived(handle.part("root"));
  const state = $derived(handle.state as { max?: number; readOnly?: boolean });
  const input = $derived(handle.part("input"));
  const indexes = $derived(Array.from({ length: state.max ?? 5 }, (_, index) => index));
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>{#each indexes as index (index)}{@const starPart = handle.part("star", { index })}{#if starPart}<svelte:element this={state.readOnly === true ? "span" : starPart.tag} {...partProps(starPart)}>{#if typeof star === "function"}{@render star(starPart.state as unknown as RatingStarView)}{:else}{star}{/if}</svelte:element>{/if}{/each}<HiddenInput part={input} {handle} /></svelte:element>
{/if}
