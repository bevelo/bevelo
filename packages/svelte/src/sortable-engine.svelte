<script lang="ts">
  // The canonical sortable list on Svelte: accepts string id arrays, optional
  // drag handle chrome, controller API, and external announcement callbacks.
  import { sortableStrictPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps } from "./headless.svelte.js";

  const EMPTY_ITEMS: readonly string[] = [];
  const HANDLE_GLYPH = "\u28ff";

  let {
    items = undefined,
    onSortChange = undefined,
    onsortchange = undefined,
    orientation = undefined,
    activationDistance = undefined,
    autoScroll = undefined,
    handle: handleProp = undefined,
    disabled = undefined,
    label = undefined,
    id = undefined,
    keyboardInstructions = undefined,
    animateGaps = undefined,
    gapDurationMs = undefined,
    frame: _frame = undefined,
    reducedMotion = undefined,
    announce = undefined,
    controller = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const itemList = $derived((items as readonly string[] | undefined) ?? EMPTY_ITEMS);

  const _uid = $props.id();
  const handle = usePrimitive(
    sortableStrictPrimitive,
    () =>
      ({
        items: itemList,
        onSortChange: onSortChange ?? onsortchange,
        orientation,
        activationDistance,
        autoScroll,
        handleOnly: handleProp === true ? true : undefined,
        disabled,
        label,
        id,
        keyboardInstructions,
        animateGaps,
        gapDurationMs,
        reducedMotion,
      }) as never,
    _uid,
  );

  const api = {
    order: (): string[] => [...(handle.api as { order(): readonly string[] }).order()],
    activeId: (): string | undefined => (handle.instance.get() as { activeId?: string }).activeId,
    overId: (): string | undefined => (handle.instance.get() as { overId?: string }).overId,
    cancel: (): void => (handle.api as { cancel(): void }).cancel(),
  };

  $effect(() => {
    const controllerBridge = controller as { api?: typeof api } | undefined;
    if (controllerBridge === undefined) return;
    controllerBridge.api = api;
    return () => {
      delete controllerBridge.api;
    };
  });

  let seenToken = -1;
  $effect(() => {
    const announceFn = announce as ((message: string) => void) | undefined;
    if (announceFn === undefined) return;
    const publish = (): void => {
      const current = handle.instance.get() as {
        announcementToken?: number;
        announcement?: string;
      };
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
  <svelte:element this={root.tag} use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, rest)}>
    {#if instructions}<svelte:element this={instructions.tag} {...partProps(instructions)}></svelte:element>{/if}
    {#if announce === undefined && announcer}<svelte:element this={announcer.tag} {...partProps(announcer)}></svelte:element>{/if}
    {#each itemList as rowId, index (rowId)}
      {@const itemPart = handle.part("item", { index })}
      {@const handlePart = handle.part("handle", { index })}
      {#if itemPart}
        <svelte:element this={itemPart.tag} {...partProps(itemPart)}>
          {#if handleProp === true && handlePart}
            <svelte:element this={handlePart.tag} {...partProps(handlePart)}>{HANDLE_GLYPH}</svelte:element>
          {/if}
          {rowId}
        </svelte:element>
      {/if}
    {/each}
  </svelte:element>
{/if}
