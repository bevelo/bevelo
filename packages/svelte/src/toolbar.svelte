<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type {
    PrimitiveToolbarApi,
    PrimitiveToolbarOptions,
    ToolbarButtonItem,
    ToolbarLinkItem,
  } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Toolbar`. */
  export interface ToolbarProps
    extends PrimitiveProps<
      PrimitiveToolbarOptions,
      {
        /** Renders a button's or link's label after its icon; the label text when left out. */
        item?: Snippet<[ToolbarButtonItem | ToolbarLinkItem]> | undefined;
      },
      HTMLDivElement
    > {}

  /** A toolbar's imperative handle: the primitive's api plus `focus()`. */
  export type ToolbarApi = PrimitiveToolbarApi & {
    /** Moves focus to the entry that holds the tab stop. */
    focus(): void;
  };
</script>

<script lang="ts">
  // The Svelte adapter for `Toolbar` on the headless path: the primitive owns
  // the roving tab stop and the arrow-key machine; the registry (core's roving
  // focus binding) turns the tab stop into real focus; Svelte owns the row.
  import { toolbarPrimitive } from "@bevelo/core";
  import type { PrimitivePart, ToolbarItem } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import ToolbarItemNode from "./toolbar-item.svelte";

  const NO_ITEMS: readonly ToolbarItem[] = [];

  let { item, ...rest }: ToolbarProps = $props();

  const split = $derived(splitOptions(toolbarPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(toolbarPrimitive, () => ({
    ...split.options,
    items: split.options.items ?? NO_ITEMS,
  }), _uid);

  const toolbarApi: ToolbarApi = {
    get activeValue() {
      return handle.api.activeValue;
    },
    focusItem: (value) => handle.api.focusItem(value),
    trackFocus: (value) => handle.api.trackFocus(value),
    focus: () => handle.api.focusItem(handle.api.activeValue),
  };

  /** The toolbar's api: `focus`, `focusItem`, `trackFocus` and `activeValue`. */
  export function api(): ToolbarApi {
    return toolbarApi;
  }

  function partOf(name: string, scope: string): PrimitivePart | undefined {
    return handle.part(name, { scope });
  }

  const root = $derived(handle.part("root"));
  const rows = $derived(split.options.items ?? NO_ITEMS);
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>{#each rows as entry (entry.value)}<ToolbarItemNode item={entry} {partOf} label={item} />{/each}</svelte:element>
{/if}
