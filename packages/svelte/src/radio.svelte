<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { Child, PrimitiveRadioItem, PrimitiveRadioOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Radio`. `value` is bindable. */
  export interface RadioProps
    extends PrimitiveProps<
      PrimitiveRadioOptions,
      {
        /** The host's mark inside every radio, as a description list. */
        indicator?: readonly Child[] | undefined;
        /** Renders a row's content inside its label-text part; the item's label when left out. */
        item?: Snippet<[PrimitiveRadioItem]> | undefined;
        /** The id of a form elsewhere in the page that the hidden radios join. */
        form?: string | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  import type { ChangeDetails } from "@bevelo/core";
  // The Svelte adapter for `Radio` on the headless path: the primitive owns the
  // selection machine and the roving tab stop; Svelte owns the rows and the
  // per-item carriers. Focus follows clicks and keys through the DOM probe —
  // the machine moves the tab stop, the probe puts the focus ring on it.
  import { radioPrimitive } from "@bevelo/core";
  import type { PrimitiveRadioApi } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";
  import HiddenInput from "./hidden-input.svelte";

  const NO_ITEMS: readonly PrimitiveRadioItem[] = [];

  let { value = $bindable(), indicator, item, form, ...rest }: RadioProps = $props();

  const split = $derived(splitOptions(radioPrimitive, rest));
  const _uid = $props.id();
  const indicatorContent = $derived(indicator !== undefined && indicator.length > 0 ? indicator : undefined);
  const handle = usePrimitive(radioPrimitive, () => {
    const report = split.options.onChange;
    return {
      ...split.options,
      value,
      indicator: indicatorContent !== undefined,
      onChange: (next: string, details: ChangeDetails) => {
        report?.(next, details as never);
        if (!details.canceled) value = next;
      },
    };
  }, _uid);

  const root = $derived(handle.part("root"));
  const rows = $derived(split.options.items ?? NO_ITEMS);

  /** The primitive's api plus `setValue(value | null)`, which chooses a value the way a click does. */
  export function api(): PrimitiveRadioApi & { setValue(next: string | null): void } {
    const kernel = handle.api as PrimitiveRadioApi;
    return {
      ...kernel,
      setValue: (next: string | null) => kernel.select(next ?? ""),
    };
  }
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>
    {#each rows as row, index (row.value)}
      {@const address = { index }}
      {@const labelPart = handle.part("label", address)}
      {@const control = handle.part("radio", address)}
      {@const mark = handle.part("indicator", address)}
      {@const iconPart = handle.part("icon", address)}
      {@const text = handle.part("label-text", address)}
      {@const descriptionPart = handle.part("description", address)}
      {@const input = handle.part("input", address)}
      {#if labelPart}<svelte:element this={labelPart.tag} {...partProps(labelPart)}>{#if control}<svelte:element this={control.tag} {...partProps(control)}>{#if mark}<svelte:element this={mark.tag} {...partProps(mark)}>{#if indicatorContent}{#each indicatorContent as child}<Describe node={child} />{/each}{/if}</svelte:element>{/if}</svelte:element>{/if}{#if iconPart && row.icon !== undefined && row.icon.length > 0}<svelte:element this={iconPart.tag} {...partProps(iconPart)}>{#each row.icon as child}<Describe node={child} />{/each}</svelte:element>{/if}{#if text}<svelte:element this={text.tag} {...partProps(text)}>{#if item}{@render item(row)}{:else}{row.label}{/if}</svelte:element>{/if}{#if descriptionPart && (row.description ?? "") !== ""}<svelte:element this={descriptionPart.tag} {...partProps(descriptionPart)}>{row.description}</svelte:element>{/if}</svelte:element>{/if}
      <HiddenInput part={input} extra={form === undefined ? undefined : { form }} />
    {/each}
  </svelte:element>
{/if}
