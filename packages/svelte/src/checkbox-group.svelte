<script lang="ts">
  // The Svelte adapter for `CheckboxGroup` on the headless path: the primitive
  // owns the multi-select machine and the roving tab stop; Svelte owns the rows.
  // Focus follows the active id through the DOM probe.
  import { checkboxGroupPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps } from "./headless.svelte.js";

  let {
    value = undefined, defaultValue = undefined, label = undefined, items = [],
    orientation = undefined, disabled = undefined,
    onchange = undefined, onvaluechange = undefined,
    onChange = undefined, onValueChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(checkboxGroupPrimitive, () => ({
    value, defaultValue, label, items, orientation, disabled,
    onChange: onChange ?? onchange,
    onValueChange: onValueChange ?? onvaluechange,
  } as never), _uid);

  const root = $derived(handle.part("root"));
  const rows = $derived(items as readonly { id: string; label: string }[]);
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, rest)}>
    {#each rows as item, index (item.id)}
      {@const address = { index }}
      {@const itemPart = handle.part("item", address)}
      {@const control = handle.part("checkbox", address)}
      {@const mark = handle.part("indicator", address)}
      {@const text = handle.part("label", address)}
      {@const description = handle.part("description", address)}
      {#if itemPart}<svelte:element this={itemPart.tag} {...partProps(itemPart)}>{#if control}<svelte:element this={control.tag} {...partProps(control)}>{#if mark}<svelte:element this={mark.tag} {...partProps(mark)}></svelte:element>{/if}</svelte:element>{/if}{#if text}<svelte:element this={text.tag} {...partProps(text)}>{item.label}</svelte:element>{/if}{#if description}<svelte:element this={description.tag} {...partProps(description)}>{item.description}</svelte:element>{/if}</svelte:element>{/if}
    {/each}
  </svelte:element>
{/if}
