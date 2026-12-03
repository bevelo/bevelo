<script lang="ts">
  import type { FrameLoop } from "@bevelo/runtime";
  import { virtualZones } from "@bevelo/dnd/dom";
  import { useDnd, useDropZone } from "../src/dnd.svelte.js";
  import { useVirtualizer } from "../src/virtual.svelte.js";
  import type { VirtualizerState } from "../src/virtual.svelte.js";
  import VirtualRow from "./virtual-row.svelte";

  let {
    keys: initial,
    frame,
    backing,
    expose,
  }: {
    keys: readonly string[];
    frame: FrameLoop;
    /** The scroller's scroll position; jsdom has no layout, so the test owns it. */
    backing: { y: number };
    expose: (handle: { list: VirtualizerState; setKeys(next: readonly string[]): void }) => void;
  } = $props();

  // svelte-ignore state_referenced_locally
  let keys = $state.raw(initial);
  let scroller = $state<HTMLElement | null>(null);

  const list = useVirtualizer(() => ({
    scroller: () => scroller,
    count: keys.length,
    key: (i: number) => keys[i]!,
    estimate: 20,
    overscan: 0,
    frame,
  }));
  const dnd = useDnd(() => ({ plugins: [virtualZones()], frame, onDrop() {} }));
  const zone = useDropZone(dnd, () => ({ id: "rows", source: list.source }));
  // svelte-ignore state_referenced_locally
  expose({ list, setKeys: (next) => (keys = next) });

  // A 300 x 100 scroller at viewport (0, 0) whose offset is `backing.y`.
  const metrics = (el: HTMLElement): void => {
    const define = (name: string, get: () => number): void => {
      Object.defineProperty(el, name, { configurable: true, get });
    };
    define("scrollTop", () => backing.y);
    define("scrollLeft", () => 0);
    define("clientWidth", () => 300);
    define("clientHeight", () => 100);
    define("clientLeft", () => 0);
    define("clientTop", () => 0);
    el.getBoundingClientRect = () => new DOMRect(0, 0, 300, 100);
    el.scrollTo = ((options: ScrollToOptions) => {
      if (options.top !== undefined) backing.y = options.top;
    }) as HTMLElement["scrollTo"];
  };
</script>

<div {@attach metrics} bind:this={scroller} data-scroller style="overflow: auto; overflow-anchor: none">
  <div {@attach zone.attach} style:height="{list.total}px" style:position="relative">
    {#each list.items as item (item.key)}
      <VirtualRow {dnd} {item} measure={list.measure} />
    {/each}
  </div>
</div>
