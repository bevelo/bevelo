<script lang="ts">
  // The Svelte adapter for `Accordion` on the headless path: the primitive owns
  // the open state, the roving tab stop and the keyboard contract; Svelte owns
  // the rows. Focus follows the primitive's `focused` value: the chained
  // keydown runs after the primitive's own handler, so a prevented default is
  // the machine saying it moved — only then does focus have somewhere to go.
  import { accordionPrimitive } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let {
    value = undefined, defaultValue = undefined, type = undefined,
    collapsible = undefined, disabled = undefined, headingLevel = undefined,
    keepMounted = undefined, items = [], id = undefined,
    onchange = undefined, onvaluechange = undefined,
    onChange = undefined, onValueChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(accordionPrimitive, () => ({
    value, defaultValue, type, collapsible, disabled, headingLevel,
    keepMounted, items, id,
    onChange: onChange ?? onchange,
    onValueChange: onValueChange ?? onvaluechange,
  } as never), _uid);

  const root = $derived(handle.part("root"));
  const rows = $derived(items as readonly { value: string; label: string; content?: readonly Child[] }[]);

</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, rest)}>
    {#each rows as item, index (item.value)}
      {@const address = { index }}
      {@const itemPart = handle.part("item", address)}
      {@const header = handle.part("header", address)}
      {@const trigger = handle.part("trigger", address)}
      {@const panel = handle.part("panel", address)}
      {#if itemPart}<svelte:element this={itemPart.tag} {...partProps(itemPart)}>{#if header}<svelte:element this={header.tag} {...partProps(header)}>{#if trigger}<svelte:element this={trigger.tag} {...partProps(trigger)}>{item.label}</svelte:element>{/if}</svelte:element>{/if}{#if panel}<svelte:element this={panel.tag} {...partProps(panel)}>{#if item.content}{#each item.content as child}<Describe node={child} />{/each}{/if}</svelte:element>{/if}</svelte:element>{/if}
    {/each}
  </svelte:element>
{/if}
