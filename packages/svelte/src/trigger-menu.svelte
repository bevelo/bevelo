<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { ChangeDetails, PrimitiveTriggerMenuOptions, TextEditorAdapter, TriggerDefinition } from "@bevelo/core";
  import type { TriggerSessionEditor } from "@bevelo/core/trigger-session";
  import type { PrimitiveProps } from "./props.js";
  import type { MenuProps } from "./menu.svelte";
  import type { TriggerMenuSelectDetails } from "./trigger-menu-inline.svelte.js";

  /**
   * Props for `TriggerMenu`. `open` is bindable. With `children` the menu is
   * the editor mode: a text field opens it on a trigger character.
   */
  export interface TriggerMenuProps
    extends PrimitiveProps<
      PrimitiveTriggerMenuOptions,
      Pick<MenuProps, "item" | "checkmark" | "radioMark" | "submenuArrow"> & {
        /** Reports a chosen item; in editor mode the details carry the trigger and an `insert`. */
        onSelect?: ((id: string, details: TriggerMenuSelectDetails) => unknown) | undefined;
        /** Editor mode: reports the query each time the active trigger's text changes. */
        onQueryChange?:
          | ((query: string, details: { readonly trigger?: string | undefined; readonly argument?: string | undefined }) => void)
          | undefined;
        /** Editor mode: the text editor the menu reads; `<TriggerMenuInput>` when absent. */
        editor?: TextEditorAdapter | TriggerSessionEditor | undefined;
        /** Editor mode: the trigger characters the menu opens on. */
        triggers?: readonly TriggerDefinition[] | undefined;
        /** Editor mode: whether the first match is highlighted as the query changes. */
        autoHighlight?: boolean | undefined;
        /** Reports open changes; editor mode includes the core session details. */
        onOpenChange?: ((open: boolean, details?: ChangeDetails<string>) => void) | undefined;
        /** Editor mode: the parts the host composes the menu from. */
        children?: Snippet | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `TriggerMenu` on the headless path: the trigger
  // primitive owns the button's keyboard contract; the nested `Menu` owns the
  // tree; the controller bridge carries open/close across. Focus is the
  // machine's: `observeOpen` answers whether the close should hand the ring
  // back to the trigger.
  import { untrack } from "svelte";
  import { triggerMenuPrimitive } from "@bevelo/core";
  import type { PrimitiveMenuApi } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import { bound } from "./bound.svelte.js";
  import Menu from "./menu.svelte";
  import TriggerMenuEditor from "./trigger-menu-editor.svelte";
  import type { TriggerMenuApi } from "./trigger-menu-inline.svelte.js";

  let {
    open = $bindable(), item, checkmark, radioMark, submenuArrow, onSelect, onQueryChange, editor, triggers, autoHighlight,
    children, ...rest
  }: TriggerMenuProps = $props();

  // The mode is decided once, from the props the host wrote.
  const editorMode = untrack(() => children !== undefined);

  const split = $derived(splitOptions(triggerMenuPrimitive, rest));

  let buttonElement = $state<HTMLButtonElement | null>(null);
  const menuController: { api?: PrimitiveMenuApi } = {};
  const openBound = bound(open);

  const _uid = $props.id();
  const handle = usePrimitive(triggerMenuPrimitive, () => ({
    ...split.options,
    // The primitive receives the host's own callback and content options too.
    onSelect: onSelect === undefined ? undefined : reportSelect,
    children,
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

  const primitive = handle.api;

  let editorPanel = $state<{ api(): TriggerMenuApi }>();
  const buttonApi: TriggerMenuApi = {
    open: () => menuController.api?.open(),
    close: () => menuController.api?.close(),
    toggle: () => {
      if (menuController.api?.isOpen() === true) menuController.api.close();
      else menuController.api?.open();
    },
    isOpen: () => menuController.api?.isOpen() ?? false,
    focus: () => buttonElement?.focus(),
    insert: () => {},
  };

  /** The menu's api: open state, focus, and (in editor mode) insert. */
  export function api(): TriggerMenuApi {
    return editorMode && editorPanel !== undefined ? editorPanel.api() : buttonApi;
  }

  const root = $derived(handle.part("root"));
  const trigger = $derived(handle.part("trigger"));
  const menuHost = $derived(handle.part("menu-host"));
  const triggerLabel = $derived(split.options.triggerLabel ?? "");
  const panelLabel = $derived(
    split.options.label === undefined || split.options.label === "" ? triggerLabel : split.options.label,
  );
  const anchor = $derived(split.options.anchor ?? (() => buttonElement ?? undefined));

  // A one-argument handler gets the id alone; React reads the arity the same way.
  function reportSelect(selected: string): void {
    if (onSelect === undefined) return;
    if (onSelect.length > 1) onSelect(selected, { arguments: {}, insert: () => {} });
    else (onSelect as (id: string) => unknown)(selected);
  }

  function menuSelect(selected: string): void {
    primitive.markReturnFocus();
    reportSelect(selected);
  }

  function menuOpenChange(next: boolean, details?: ChangeDetails<string>): void {
    const shouldFocus = primitive.observeOpen(next);
    split.options.onOpenChange?.(next);
    if (details?.canceled !== true) openBound.reported(next);
    if (!next && shouldFocus) {
      buttonElement?.focus();
    }
  }
</script>

{#if editorMode}
  <TriggerMenuEditor bind:this={editorPanel} {...split.attrs} {open} {editor} {triggers} {autoHighlight} {onSelect} {onQueryChange} onOpenChange={split.options.onOpenChange} {children} />
{:else if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>{#if trigger}<svelte:element this={trigger.tag} bind:this={buttonElement} {...partProps(trigger, split.options.id !== undefined ? { id: split.options.id } : {})}>{triggerLabel}</svelte:element>{/if}{#if menuHost}<svelte:element this={menuHost.tag} {...partProps(menuHost)}></svelte:element>{/if}<Menu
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
