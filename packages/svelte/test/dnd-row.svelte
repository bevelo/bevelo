<script lang="ts">
  import type { Dnd } from "@bevelo/dnd/dom";
  import type { Operation } from "@bevelo/dnd/state";
  import { useDragItem } from "../src/dnd.svelte.js";

  let { dnd, key, left }: { dnd: Dnd<Operation>; key: string; left: number } = $props();

  // svelte-ignore state_referenced_locally
  const item = useDragItem(dnd, () => key);

  // jsdom has no layout: rows are 20 tall, stacked by their place among their siblings.
  const box = (el: HTMLElement): void => {
    el.getBoundingClientRect = () => {
      const index = [...(el.parentElement?.children ?? [])].indexOf(el);
      return new DOMRect(left, index * 20, 100, 20);
    };
  };
</script>

<li {@attach box} {@attach item.attach} {...item.attrs} data-key={key} data-lifted={String(item.dragging)}>{key}</li>
