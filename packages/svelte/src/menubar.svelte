<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { MenubarItem, PrimitiveMenubarApi, PrimitiveMenubarOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** One menu trigger's state, as the `item` snippet receives it. */
  export interface MenubarItemState {
    readonly value: string;
    readonly label: string;
    readonly disabled: boolean;
    readonly open: boolean;
  }

  /** Props for `Menubar`. `expanded` is bindable: an open request writes the menu's value, Escape writes "". */
  export interface MenubarProps
    extends PrimitiveProps<
      PrimitiveMenubarOptions,
      {
        /** Renders a menu trigger's content in place of its label text. */
        item?: Snippet<[MenubarItem, MenubarItemState]> | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Menubar` on the headless path: the primitive owns
  // the open machine and the roving tab stop; Svelte owns the item buttons and
  // focus orchestration.
  import { menubarPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  const NO_ITEMS: readonly MenubarItem[] = [];

  let { expanded = $bindable(), item, ...rest }: MenubarProps = $props();

  const split = $derived(splitOptions(menubarPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(menubarPrimitive, () => {
    const reportOpen = split.options.onMenuOpen;
    const reportClose = split.options.onMenuClose;
    return {
      ...split.options,
      expanded,
      onMenuOpen: (value: string) => {
        expanded = value;
        reportOpen?.(value);
      },
      onMenuClose: () => {
        expanded = "";
        reportClose?.();
      },
    };
  }, _uid);

  /** The primitive's api: `focusItem`, `trackFocus` and `activeValue`. */
  export function api(): PrimitiveMenubarApi {
    return handle.api;
  }

  const root = $derived(handle.part("root"));
  const itemList = $derived(split.options.items ?? NO_ITEMS);
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>
    {#each itemList as entry, index (entry.value)}
      {@const trigger = handle.part("menu-trigger", { index })}
      {#if trigger}
        <svelte:element this={trigger.tag} {...partProps(trigger)}>{#if item}{@render item(entry, trigger.state as unknown as MenubarItemState)}{:else}{entry.label}{/if}</svelte:element>
      {/if}
    {/each}
  </svelte:element>
{/if}
