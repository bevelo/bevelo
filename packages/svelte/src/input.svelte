<script lang="ts">
  // The Svelte adapter for `Input` on the headless path: the primitive and its
  // Core bindings own the value machine, focus restoration, and keyboard
  // contract; Svelte owns the elements.
  import { inputPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps } from "./headless.svelte.js";

  let {
    value = undefined, defaultValue = undefined, type = undefined,
    placeholder = undefined, disabled = undefined, readOnly = undefined,
    required = undefined, invalid = undefined, valid = undefined, name = undefined,
    label = undefined, autocomplete = undefined, inputMode = undefined, id = undefined,
    describedBy = undefined, clearable = undefined,
    onchange = undefined, onvaluechange = undefined, onenter = undefined, onclear = undefined,
    onChange = undefined, onValueChange = undefined, onEnter = undefined, onClear = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(inputPrimitive, () => ({
    value, defaultValue, type, placeholder, disabled, readOnly, required,
    invalid, valid, name, label, autocomplete, inputMode, id, describedBy, clearable,
    onChange: onChange ?? onchange,
    onValueChange: onValueChange ?? onvaluechange,
    onEnter: onEnter ?? onenter,
    onClear: onClear ?? onclear,
  } as never), _uid);

  const root = $derived(handle.part("root"));
  const control = $derived(handle.part("control"));
  const clear = $derived(handle.part("clear"));
  const clearIcon = $derived(handle.part("clear-icon"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>{#if control}<svelte:element this={control.tag} use:bindPartAction={{ handle: handle as never, name: "control", revision: handle.revision }} {...partProps(control)}></svelte:element>{/if}{#if clear}<svelte:element this={clear.tag} use:bindPartAction={{ handle: handle as never, name: "clear", revision: handle.revision }} {...partProps(clear)}>{#if clearIcon}<svelte:element this={clearIcon.tag} {...partProps(clearIcon)}>×</svelte:element>{:else}×{/if}</svelte:element>{/if}</svelte:element>
{/if}
