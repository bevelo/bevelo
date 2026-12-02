<script lang="ts">
  // The Svelte adapter for `TriggerMenu` on the headless path: the trigger
  // primitive owns the button's keyboard contract; the nested `Menu` owns the
  // tree; the controller bridge carries open/close across. Focus is the
  // machine's: `observeOpen` answers whether the close should hand the ring
  // back to the trigger.
  import { triggerMenuPrimitive } from "@bevelo/core";
  import type { PrimitiveMenuApi } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps } from "./headless.svelte.js";
  import Menu from "./menu.svelte";

  let {
    triggerLabel = "", items = [], placement = undefined, label = "",
    open = undefined, defaultOpen = undefined, closeOnSelect = undefined,
    hoverDelay = undefined, schedule = undefined, disabled = undefined, id = undefined,
    onselect = undefined, onopenchange = undefined,
    onSelect = undefined, onOpenChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  let buttonElement = $state<HTMLButtonElement | null>(null);
  const menuController: { api?: PrimitiveMenuApi } = {};

  const _uid = $props.id();
  const handle = usePrimitive(triggerMenuPrimitive, () => {
    const options: Record<string, unknown> = {
      triggerLabel,
      items,
      requestToggle: (request: string) => {
        if (request === "open") {
          menuController.api?.open();
          return;
        }
        menuController.api?.close();
      },
    };
    if (placement !== undefined) options["placement"] = placement;
    if (label !== "") options["label"] = label;
    if (open !== undefined) options["open"] = open;
    if (defaultOpen !== undefined) options["defaultOpen"] = defaultOpen;
    if (closeOnSelect !== undefined) options["closeOnSelect"] = closeOnSelect;
    if (hoverDelay !== undefined) options["hoverDelay"] = hoverDelay;
    if (schedule !== undefined) options["schedule"] = schedule;
    if (disabled !== undefined) options["disabled"] = disabled;
    if (id !== undefined) options["id"] = id;
    return options;
  }, _uid);

  const api = handle.api as unknown as {
    observeOpen(next: boolean): boolean;
    markReturnFocus(): void;
  };

  const root = $derived(handle.part("root"));
  const trigger = $derived(handle.part("trigger"));
  const menuHost = $derived(handle.part("menu-host"));
  const panelLabel = $derived(label === "" ? triggerLabel : label);

  function menuSelect(selected: string): void {
    api.markReturnFocus();
    (onSelect ?? onselect)?.(selected);
  }

  function menuOpenChange(next: boolean, details: unknown): void {
    const shouldFocus = api.observeOpen(next);
    (onOpenChange ?? onopenchange)?.(next, details);
    if (!next && shouldFocus) {
      buttonElement?.focus();
    }
  }
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, rest)}>{#if trigger}<svelte:element this={trigger.tag} bind:this={buttonElement} {...partProps(trigger, id !== undefined ? { id } : {})}>{triggerLabel}</svelte:element>{/if}{#if menuHost}<svelte:element this={menuHost.tag} {...partProps(menuHost)}></svelte:element>{/if}<Menu
    controller={menuController}
    anchor={() => buttonElement ?? undefined}
    {items}
    {placement}
    label={panelLabel}
    {open}
    {defaultOpen}
    {closeOnSelect}
    {hoverDelay}
    {schedule}
    onSelect={menuSelect}
    onOpenChange={menuOpenChange}
  /></svelte:element>
{/if}
