<script module lang="ts">
  // @stable — follows semver.
  import type { PrimitiveTriggerMenuOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";
  import type { MenuProps } from "./menu.svelte";

  /** Props for `TriggerMenu`. `open` is bindable. */
  export interface TriggerMenuProps
    extends PrimitiveProps<
      PrimitiveTriggerMenuOptions,
      Pick<MenuProps, "item" | "checkmark" | "radioMark" | "submenuArrow">,
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `TriggerMenu` on the headless path: the trigger
  // primitive owns the button's keyboard contract; the nested `Menu` owns the
  // tree; the controller bridge carries open/close across. Focus is the
  // machine's: `observeOpen` answers whether the close should hand the ring
  // back to the trigger.
  import { triggerMenuPrimitive } from "@bevelo/core";
  import type { ChangeDetails, PrimitiveMenuApi } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import { bound } from "./bound.svelte.js";
  import Menu from "./menu.svelte";

  let { open = $bindable(), item, checkmark, radioMark, submenuArrow, ...rest }: TriggerMenuProps =
    $props();

  const split = $derived(splitOptions(triggerMenuPrimitive, rest));

  let buttonElement = $state<HTMLButtonElement | null>(null);
  const menuController: { api?: PrimitiveMenuApi } = {};
  const openBound = bound(open);

  const _uid = $props.id();
  const handle = usePrimitive(triggerMenuPrimitive, () => ({
    ...split.options,
    open: openBound.option(open),
    defaultOpen: open ?? split.options.defaultOpen,
    requestToggle: (request: string) => {
      if (request === "open") {
        menuController.api?.open();
        return;
      }
      menuController.api?.close();
    },
  }), _uid);

  const api = handle.api;

  const root = $derived(handle.part("root"));
  const trigger = $derived(handle.part("trigger"));
  const menuHost = $derived(handle.part("menu-host"));
  const triggerLabel = $derived(split.options.triggerLabel ?? "");
  const panelLabel = $derived(
    split.options.label === undefined || split.options.label === "" ? triggerLabel : split.options.label,
  );
  const anchor = $derived(split.options.anchor ?? (() => buttonElement ?? undefined));

  function menuSelect(selected: string): void {
    api.markReturnFocus();
    split.options.onSelect?.(selected);
  }

  function menuOpenChange(next: boolean, details?: ChangeDetails<string>): void {
    const shouldFocus = api.observeOpen(next);
    split.options.onOpenChange?.(next);
    if (details?.canceled !== true) openBound.reported(next);
    if (!next && shouldFocus) {
      buttonElement?.focus();
    }
  }
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>{#if trigger}<svelte:element this={trigger.tag} bind:this={buttonElement} {...partProps(trigger, split.options.id !== undefined ? { id: split.options.id } : {})}>{triggerLabel}</svelte:element>{/if}{#if menuHost}<svelte:element this={menuHost.tag} {...partProps(menuHost)}></svelte:element>{/if}<Menu
    controller={menuController}
    {anchor}
    items={split.options.items}
    placement={split.options.placement}
    label={panelLabel}
    bind:open
    defaultOpen={split.options.defaultOpen}
    closeOnSelect={split.options.closeOnSelect}
    hoverDelay={split.options.hoverDelay}
    schedule={split.options.schedule}
    {item}
    {checkmark}
    {radioMark}
    {submenuArrow}
    onSelect={menuSelect}
    onOpenChange={menuOpenChange}
  /></svelte:element>
{/if}
