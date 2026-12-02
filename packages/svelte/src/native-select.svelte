<script lang="ts">
  // The Svelte adapter for `NativeSelect` on the headless path: renders a
  // labelled `<select>` with placeholder prompt, options, and chevron icon.
  import { nativeSelectPrimitive, nativeSelectPrompt } from "@bevelo/core";
  import type { NativeSelectOption } from "@bevelo/core";
  import { usePrimitive, partProps } from "./headless.svelte.js";

  const EMPTY_OPTIONS: readonly NativeSelectOption[] = [];

  let {
    options = undefined,
    value = undefined,
    defaultValue = undefined,
    label = undefined,
    placeholder = undefined,
    disabled = undefined,
    required = undefined,
    invalid = undefined,
    name = undefined,
    id = undefined,
    describedBy = undefined,
    size = undefined,
    onChange = undefined,
    onchange = undefined,
    onValueChange = undefined,
    onvaluechange = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const optionList = $derived(
    (options as readonly NativeSelectOption[] | undefined) ?? EMPTY_OPTIONS,
  );
  const labelText = $derived((label as string | undefined) ?? "");
  const placeholderText = $derived((placeholder as string | undefined) ?? "");
  const prompt = $derived(nativeSelectPrompt({ options: optionList, placeholder: placeholderText }));

  const _uid = $props.id();
  const handle = usePrimitive(
    nativeSelectPrimitive,
    () => {
      const opts: Record<string, unknown> = {
        options: optionList,
        label: labelText,
        placeholder: placeholderText,
        disabled: disabled === true,
        required: required === true,
        invalid: invalid === true,
        name: (name as string | undefined) ?? "",
      };
      if (value !== undefined) opts["value"] = value;
      if (defaultValue !== undefined) opts["defaultValue"] = defaultValue;
      if (id !== undefined) opts["id"] = id;
      if (describedBy !== undefined) opts["describedBy"] = describedBy;
      if (size !== undefined) opts["size"] = size;
      const changeHandler = onChange ?? onchange;
      const valueChangeHandler = onValueChange ?? onvaluechange;
      if (changeHandler !== undefined) opts["onChange"] = changeHandler;
      if (valueChangeHandler !== undefined) opts["onValueChange"] = valueChangeHandler;
      return opts as never;
    },
    _uid,
  );

  const root = $derived(handle.part("root"));
  const marker = $derived(handle.part("required-marker"));
  const caption = $derived(handle.part("label"));
  const select = $derived(handle.part("select"));
  const icon = $derived(handle.part("icon"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>
    {#if labelText !== "" && caption}
      <svelte:element this={caption.tag} {...partProps(caption)}>{labelText}{#if marker}<svelte:element this={marker.tag} {...partProps(marker)}>*</svelte:element>{/if}</svelte:element>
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
            {option.label}
          </option>
        {/each}
      </svelte:element>
    {/if}
    {#if icon}
      <svelte:element this={icon.tag} {...partProps(icon)}>▾</svelte:element>
    {/if}
  </svelte:element>
{/if}
