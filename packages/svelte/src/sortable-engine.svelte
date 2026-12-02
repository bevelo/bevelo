<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { PrimitiveSortableStrictOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";
  import type { SortableRowState } from "./sortable.svelte";

  /** The imperative half a `controller` object receives while the list is mounted. */
  export interface SortableEngineApi {
    order(): string[];
    activeId(): string | undefined;
    overId(): string | undefined;
    cancel(): void;
  }

  /** Props for `SortableEngine`. `items` and `selectedIds` are bindable. */
  export interface SortableEngineProps
    extends PrimitiveProps<
      PrimitiveSortableStrictOptions,
      {
        /** Draws a drag handle in every row; only a press on it starts a pointer drag. */
        handle?: boolean | undefined;
        /** The drag handle's content. */
        handleIcon?: string | Snippet | undefined;
        /** Receives every announcement instead of the built-in live region. */
        announce?: ((message: string) => void) | undefined;
        /** An object the list writes its `api` onto while mounted. */
        controller?: { api?: SortableEngineApi | undefined } | undefined;
        /** Renders a row's content inside its item part; the row id when left out. */
        item?: Snippet<[string, SortableRowState]> | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The canonical sortable list on Svelte: accepts string id arrays, optional
  // drag handle chrome, controller API, and external announcement callbacks.
  import { sortableStrictPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  let {
    items = $bindable([]),
    selectedIds = $bindable(),
    handle: handleProp,
    handleIcon = "⣿",
    announce,
    controller,
    item: itemSnippet,
    ...rest
  }: SortableEngineProps = $props();

  const split = $derived(splitOptions(sortableStrictPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(sortableStrictPrimitive, () => {
    const reportSort = split.options.onSortChange;
    const reportSelection = split.options.onSelectionChange;
    return {
      ...split.options,
      items,
      onSortChange: (ids: string[]) => {
        items = ids;
        reportSort?.(ids);
      },
      selectedIds,
      onSelectionChange: (ids: string[]) => {
        selectedIds = ids;
        reportSelection?.(ids);
      },
      handleOnly: split.options.handleOnly ?? (handleProp === true ? true : undefined),
    };
  }, _uid);

  const api: SortableEngineApi = {
    order: () => [...handle.api.order()],
    activeId: () => (handle.instance.get() as { activeId?: string }).activeId,
    overId: () => (handle.instance.get() as { overId?: string }).overId,
    cancel: () => handle.api.cancel(),
  };

  $effect(() => {
    if (controller === undefined) return;
    const bridge = controller;
    bridge.api = api;
    return () => {
      delete bridge.api;
    };
  });

  let seenToken = -1;
  $effect(() => {
    const announceFn = announce;
    if (announceFn === undefined) return;
    const publish = (): void => {
      const current = handle.instance.get() as { announcementToken?: number; announcement?: string };
      if (current.announcementToken !== undefined && current.announcementToken !== seenToken) {
        seenToken = current.announcementToken;
        if (current.announcement !== undefined && current.announcement !== "") {
          announceFn(current.announcement);
        }
      }
    };
    publish();
    return handle.instance.subscribe(publish);
  });

  const root = $derived(handle.part("root"));
  const instructions = $derived(handle.part("instructions"));
  const announcer = $derived(handle.part("announcer"));
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>
    {#if instructions}<svelte:element this={instructions.tag} {...partProps(instructions)}></svelte:element>{/if}
    {#if announce === undefined && announcer}<svelte:element this={announcer.tag} {...partProps(announcer)}></svelte:element>{/if}
    {#each items as rowId, index (rowId)}
      {@const itemPart = handle.part("item", { index })}
      {@const handlePart = handle.part("handle", { index })}
      {#if itemPart}
        <svelte:element this={itemPart.tag} {...partProps(itemPart)}>
          {#if handleProp === true && handlePart}
            <svelte:element this={handlePart.tag} {...partProps(handlePart)}>{#if typeof handleIcon === "function"}{@render handleIcon()}{:else}{handleIcon}{/if}</svelte:element>
          {/if}
          {#if itemSnippet}{@render itemSnippet(rowId, itemPart.state as unknown as SortableRowState)}{:else}{rowId}{/if}
        </svelte:element>
      {/if}
    {/each}
  </svelte:element>
{/if}
