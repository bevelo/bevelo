<script module lang="ts">
  import type { Snippet } from "svelte";
  import type { NativeSelectOption, PrimitiveNativeSelectOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `NativeSelect`. `value` is bindable. */
  export interface NativeSelectProps
    extends PrimitiveProps<
      PrimitiveNativeSelectOptions,
      {
        /** Renders an option's text in place of its label; an `<option>` holds text only. */
        item?: Snippet<[NativeSelectOption]> | undefined;
        /** The chevron's content. */
        chevron?: string | Snippet | undefined;
        /** The required marker after the label text. */
        requiredMarker?: string | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `NativeSelect` on the headless path: renders a
  // labelled `<select>` with placeholder prompt, options, and chevron icon.
  import { nativeSelectPrimitive, nativeSelectPrompt } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  const EMPTY_OPTIONS: readonly NativeSelectOption[] = [];

  let {
    value = $bindable(), item, chevron = "▾", requiredMarker = "*", ...rest
  }: NativeSelectProps = $props();

  const split = $derived(splitOptions(nativeSelectPrimitive, rest));
  const optionList = $derived(split.options.options ?? EMPTY_OPTIONS);
  const labelText = $derived(split.options.label ?? "");
  const prompt = $derived(
    nativeSelectPrompt({ options: optionList, placeholder: split.options.placeholder ?? "" }),
  );

  const _uid = $props.id();
  const handle = usePrimitive(nativeSelectPrimitive, () => {
    const report = split.options.onChange ?? split.options.onValueChange;
    return {
      ...split.options,
      value,
      onChange: (next: string) => {
        value = next;
        report?.(next);
      },
      onValueChange: undefined,
    };
  }, _uid);

  const root = $derived(handle.part("root"));
  const marker = $derived(handle.part("required-marker"));
  const caption = $derived(handle.part("label"));
  const select = $derived(handle.part("select"));
  const icon = $derived(handle.part("icon"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>
    {#if labelText !== "" && caption}
      <svelte:element this={caption.tag} {...partProps(caption)}>{labelText}{#if marker}<svelte:element this={marker.tag} {...partProps(marker)}>{requiredMarker}</svelte:element>{/if}</svelte:element>
    {/if}
    {#if select}
      <svelte:element this={select.tag} {...partProps(select)}>
        {#if prompt !== undefined}
          <option value="" disabled>{prompt}</option>
        {/if}
        {#each optionList as option (option.value)}
          <option
            value={option.value}
            disabled={option.disabled === true ? true : undefined}
            data-slot="native-select-option"
          >
            {#if item}{@render item(option)}{:else}{option.label}{/if}
          </option>
        {/each}
      </svelte:element>
    {/if}
    {#if icon}
      <svelte:element this={icon.tag} {...partProps(icon)}>{#if typeof chevron === "function"}{@render chevron()}{:else}{chevron}{/if}</svelte:element>
    {/if}
  </svelte:element>
{/if}
