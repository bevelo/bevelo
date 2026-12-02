<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { PrimitiveOtpInputOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `OtpInput`. `value` is bindable. */
  export interface OtpInputProps
    extends PrimitiveProps<
      PrimitiveOtpInputOptions,
      {
        /** The mark between two groups of cells. */
        separator?: string | Snippet | undefined;
        /** The id of a form elsewhere in the page that the hidden carrier joins. */
        form?: string | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `OtpInput` on the headless path: the primitive owns
  // the cell machine; Svelte owns the cells. A rejected edit is re-asserted
  // back out of the DOM, and the primitive's focusRequest is carried out once
  // the cells exist — `focusRequest` is 0 until a gesture asks, so a mount
  // never steals focus.
  import { otpInputPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import HiddenInput from "./hidden-input.svelte";

  let { value = $bindable(), separator = "–", form, ...rest }: OtpInputProps = $props();

  const split = $derived(splitOptions(otpInputPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(otpInputPrimitive, () => {
    const report = split.options.onChange;
    return {
      ...split.options,
      value,
      onChange: (next: string) => {
        value = next;
        report?.(next);
      },
    };
  }, _uid);

  const root = $derived(handle.part("root"));
  const input = $derived(handle.part("input"));
  const state = $derived(handle.state as { length: number; groupSize: number });
  const count = $derived(state.length);
  const grouping = $derived(state.groupSize);
  const indices = $derived(Array.from({ length: count }, (_, index) => index));
  const runs = $derived.by(() => {
    if (grouping > 0 && count > grouping) {
      const list: number[][] = [];
      for (let start = 0; start < count; start += grouping) {
        list.push(indices.slice(start, start + grouping));
      }
      return list;
    }
    return [indices];
  });
</script>

{#snippet cell(index: number)}
  {@const part = handle.part("cell", { index })}
  {#if part}
    <svelte:element this={part.tag} {...partProps(part)}></svelte:element>
  {/if}
{/snippet}

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>
    {#if grouping > 0 && count > grouping}
      {#each runs as run, runIndex ("group-" + runIndex)}
        {#if runIndex > 0}
          {@const separatorPart = handle.part("separator", { index: runIndex })}
          {#if separatorPart}<svelte:element this={separatorPart.tag} {...partProps(separatorPart)}>{#if typeof separator === "function"}{@render separator()}{:else}{separator}{/if}</svelte:element>{/if}
        {/if}
        {@const group = handle.part("group", { index: runIndex })}
        {#if group}
          <svelte:element this={group.tag} {...partProps(group)}>
            {#each run as index (index)}
              {@render cell(index)}
            {/each}
          </svelte:element>
        {/if}
      {/each}
    {:else}
      {#each indices as index (index)}
        {@render cell(index)}
      {/each}
    {/if}
    <HiddenInput part={input} {handle} extra={form === undefined ? undefined : { form }} />
  </svelte:element>
{/if}
