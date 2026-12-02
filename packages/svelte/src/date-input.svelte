<script lang="ts">
  // The Svelte adapter for `DateInput` on the headless path: the primitive owns
  // the parse/validate machine; Svelte owns the field and the picker button
  // (the `▾` is the component's own content).
  import { dateInputPrimitive } from "@bevelo/core";
  import { usePrimitive, partProps } from "./headless.svelte.js";

  let {
    value = undefined, defaultValue = undefined, min = undefined, max = undefined,
    today = undefined, disabled = undefined, readOnly = undefined, label = undefined,
    locale = undefined, pickable = undefined, pickerLabel = undefined, id = undefined,
    onchange = undefined, onvaluechange = undefined, oninvalid = undefined, onopenpicker = undefined,
    onChange = undefined, onValueChange = undefined, onInvalid = undefined, onOpenPicker = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(dateInputPrimitive, () => ({
    value, defaultValue, min, max, today, disabled, readOnly, label, locale,
    pickable, pickerLabel,
    onChange: onChange ?? onchange,
    onValueChange: onValueChange ?? onvaluechange,
    onInvalid: onInvalid ?? oninvalid,
    onOpenPicker: onOpenPicker ?? onopenpicker,
  } as never), _uid);

  const root = $derived(handle.part("root"));
  const input = $derived(handle.part("input"));
  const picker = $derived(handle.part("picker"));
  const pickerIcon = $derived(handle.part("picker-icon"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>{#if input}<svelte:element this={input.tag} {...partProps(input, id !== undefined ? { id } : {})}></svelte:element>{/if}{#if picker}<svelte:element this={picker.tag} {...partProps(picker)}>{#if pickerIcon}<svelte:element this={pickerIcon.tag} {...partProps(pickerIcon)}>▾</svelte:element>{:else}▾{/if}</svelte:element>{/if}</svelte:element>
{/if}
