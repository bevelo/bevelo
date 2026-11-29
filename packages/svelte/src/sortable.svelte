<script lang="ts">
  // The Svelte adapter for `Sortable` on the headless path: the strict
  // primitive owns the drag machine; core's list binding owns the pointer
  // geometry; Svelte owns the rows. The facade is flat props over the strict
  // single-list composition.
  import { sortableStrictPrimitive } from "@ui-kit/core";
  import { bindSortableList } from "@ui-kit/core";
  import { onDestroy } from "svelte";
  import { usePrimitive, partProps } from "./headless.svelte";

  let {
    items = [], orientation = undefined, activationDistance = undefined,
    disabled = undefined, label = undefined, id = undefined,
    keyboardInstructions = undefined, animateGaps = undefined, gapDurationMs = undefined,
    reducedMotion = undefined, autoScroll = undefined,
    onreorder = undefined, onReorder = undefined, ...rest
  }: Record<string, unknown> = $props();

  const itemList = $derived(items as readonly { id: string; label: string }[]);

  const handle = usePrimitive(sortableStrictPrimitive, () => ({
    items: itemList.map((item) => item.id),
    onSortChange: onReorder ?? onreorder,
    orientation, activationDistance, disabled, label, id,
    keyboardInstructions, animateGaps, gapDurationMs, reducedMotion,
  } as never));

  let rootNode = $state<HTMLElement | null>(null);
  let unbind: (() => void) | null = null;

  $effect(() => {
    if (rootNode !== null && unbind === null) {
      unbind = bindSortableList(rootNode, handle.instance as never, () => ({
        ...(autoScroll === undefined || autoScroll === false ? {} : { autoScroll }),
        ...(reducedMotion === undefined ? {} : { reducedMotion }),
      })) as unknown as () => void;
    }
  });

  onDestroy(() => {
    unbind?.();
    unbind = null;
  });

  const root = $derived(handle.part("root"));
  const instructions = $derived(handle.part("instructions"));
  const announcer = $derived(handle.part("announcer"));
</script>

{#if root}
  <svelte:element this={root.tag} bind:this={rootNode} {...partProps(root, rest)}>
    {#if instructions}<svelte:element this={instructions.tag} {...partProps(instructions)}></svelte:element>{/if}
    {#if announcer}<svelte:element this={announcer.tag} {...partProps(announcer)}></svelte:element>{/if}
    {#each itemList as item, index (item.id)}
      {@const itemPart = handle.part("item", { index })}
      {#if itemPart}<svelte:element this={itemPart.tag} {...partProps(itemPart)}>{item.label}</svelte:element>{/if}
    {/each}
  </svelte:element>
{/if}
