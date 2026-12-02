<script lang="ts">
  // The Svelte adapter for `ToggleGroup` on the headless path: the primitive
  // owns the selection machine and the roving tab stop; Svelte owns the row.
  // RTL needs the capture-phase interception: the machine's arrow table is LTR,
  // so in a right-to-left subtree the keys swap direction before it ever sees
  // them, and the adapter does the stepping itself.
  import { toggleGroupPrimitive } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let {
    value = undefined, defaultValue = undefined, type = undefined,
    orientation = undefined, disabled = undefined, items = [], label = undefined,
    id = undefined, onchange = undefined, onvaluechange = undefined,
    onChange = undefined, onValueChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(toggleGroupPrimitive, () => ({
    value, defaultValue: defaultValue ?? [], type, orientation, disabled, items,
    label, id,
    onChange: onChange ?? onchange,
    onValueChange: onValueChange ?? onvaluechange,
  } as never), _uid);

  const root = $derived(handle.part("root"));
  const rows = $derived(items as readonly { value: string; label: string; icon?: readonly Child[] }[]);
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, rest)}>
    {#each rows as item, index (item.value)}
      {@const address = { index }}
      {@const toggle = handle.part("toggle", address)}
      {@const icon = handle.part("icon", address)}
      {#if toggle}<svelte:element this={toggle.tag} {...partProps(toggle)}>{#if icon && item.icon !== undefined && item.icon.length > 0}<svelte:element this={icon.tag} {...partProps(icon)}>{#each item.icon as child}<Describe node={child} />{/each}</svelte:element>{/if}{item.label}</svelte:element>{/if}
    {/each}
  </svelte:element>
{/if}
