<script lang="ts">
  // The Svelte adapter for `Sortable` on the headless path: the strict
  // primitive owns the drag machine; core's list binding owns the pointer
  // geometry; Svelte owns the rows. The facade is flat props over the strict
  // single-list composition.
  import { sortableStrictPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps } from "./headless.svelte.js";

  let {
    items = [], orientation = undefined, activationDistance = undefined,
    disabled = undefined, label = undefined, id = undefined,
    keyboardInstructions = undefined, animateGaps = undefined, gapDurationMs = undefined,
    reducedMotion = undefined, autoScroll = undefined,
    onreorder = undefined, onReorder = undefined, ...rest
  }: Record<string, unknown> = $props();

  const itemList = $derived(items as readonly { id: string; label: string }[]);

  const _uid = $props.id();
  const handle = usePrimitive(sortableStrictPrimitive, () => ({
    items: itemList.map((item) => item.id),
    onSortChange: onReorder ?? onreorder,
    orientation, activationDistance, disabled, label, id,
    keyboardInstructions, animateGaps, gapDurationMs, reducedMotion, autoScroll,
  } as never), _uid);

  const root = $derived(handle.part("root"));
  const instructions = $derived(handle.part("instructions"));
  const announcer = $derived(handle.part("announcer"));
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, rest)}>
    {#if instructions}<svelte:element this={instructions.tag} {...partProps(instructions)}></svelte:element>{/if}
    {#if announcer}<svelte:element this={announcer.tag} {...partProps(announcer)}></svelte:element>{/if}
    {#each itemList as item, index (item.id)}
      {@const itemPart = handle.part("item", { index })}
      {#if itemPart}<svelte:element this={itemPart.tag} {...partProps(itemPart)}>{item.label}</svelte:element>{/if}
    {/each}
  </svelte:element>
{/if}
