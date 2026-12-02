<script lang="ts">
  // The Svelte adapter for `MentionMenu` on the headless path: the primitive
  // owns the trigger detection, the filter machine and the text commits; the
  // caret panel positions the list at the caret; Svelte owns the field and the
  // rows. Text flows both ways: a commit token writes the machine's text into
  // the field, a controlled host text writes back into the machine.
  import { mentionMenuPrimitive } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, portal } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  const EMPTY_ITEMS: readonly never[] = [];

  let {
    defaultText = undefined, trigger = undefined, items = EMPTY_ITEMS,
    disabled = undefined, label = undefined, placeholder = undefined,
    field = undefined, status = "", text = undefined, id = undefined,
    filter = undefined, insert = undefined,
    ontextchange = undefined, onselect = undefined, onopenchange = undefined,
    onTextChange = undefined, onSelect = undefined, onOpenChange = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(mentionMenuPrimitive, () => ({
    defaultText, trigger, items, disabled, label, placeholder, field, status, text, id,
    filter, insert,
    onTextChange: onTextChange ?? ontextchange,
    onSelect: onSelect ?? onselect,
    onOpenChange: onOpenChange ?? onopenchange,
  } as never), _uid);

  const api = handle.api as unknown as {
    entries(): readonly { item: { id: string; label: string; description?: string; icon?: Child } }[];
    sections(): readonly { group?: string; options: readonly { index: number }[] }[];
  };

  const root = $derived(handle.part("root"));
  const input = $derived(handle.part("input"));
  const panel = $derived(handle.part("panel"));
  const statusPart = $derived(handle.part("status"));
  const emptyPart = $derived(handle.part("empty"));
  const listPart = $derived(handle.part("list"));

  const entries = $derived.by(() => {
    handle.revision;
    return api.entries();
  });
  const sections = $derived.by(() => {
    handle.revision;
    return api.sections();
  });
  const fieldTag = $derived(field === "input" ? "input" : "textarea");
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>
    {#if input}
      <svelte:element this={fieldTag} use:bindPartAction={{ handle: handle as never, name: "input", revision: handle.revision }} {...partProps(input, { onchange: () => {} })}></svelte:element>
    {/if}
    {#if panel}
      <svelte:element this={panel.tag} use:portal use:bindPartAction={{ handle: handle as never, name: "panel", revision: handle.revision }} {...partProps(panel)}>
        {#if statusPart}<svelte:element this={statusPart.tag} {...partProps(statusPart)}>{status === "" ? "" : status as string}</svelte:element>{/if}
        {#if emptyPart}<svelte:element this={emptyPart.tag} {...partProps(emptyPart)}>No matches</svelte:element>{/if}
        {#if listPart}
          <svelte:element this={listPart.tag} {...partProps(listPart)}>
            {#each sections as section, sectionIndex ("section:" + sectionIndex)}
              {@const sepAddress = { index: sectionIndex }}
              {@const separator = handle.part("separator", sepAddress)}
              {#if separator}<svelte:element this={separator.tag} {...partProps(separator)}></svelte:element>{/if}
              {#snippet rows()}
                {#each section.options as option (option.index)}
                  {@const entry = entries[option.index]}
                  {@const address = { index: option.index }}
                  {#if entry !== undefined}
                    {@const itemPart = handle.part("item", address)}
                    {@const iconPart = handle.part("icon", address)}
                    {@const labelNode = handle.part("label", address)}
                    {@const hint = handle.part("hint", address)}
                    {#if itemPart}
                      <svelte:element this={itemPart.tag} use:bindPartAction={{ handle: handle as never, name: "item", address, revision: handle.revision }} {...partProps(itemPart)}>{#if iconPart && entry.item.icon !== undefined}<svelte:element this={iconPart.tag} {...partProps(iconPart)}><Describe node={entry.item.icon} /></svelte:element>{/if}{#if labelNode}<svelte:element this={labelNode.tag} {...partProps(labelNode)}>{entry.item.label}</svelte:element>{:else}{entry.item.label}{/if}{#if hint}<svelte:element this={hint.tag} {...partProps(hint)}>{entry.item.description ?? ""}</svelte:element>{/if}</svelte:element>
                    {/if}
                  {/if}
                {/each}
              {/snippet}
              {#if section.group === undefined}
                {@render rows()}
              {:else}
                {@const groupPart = handle.part("group", sepAddress)}
                {@const groupLabel = handle.part("group-label", sepAddress)}
                {#if groupPart}
                  <svelte:element this={groupPart.tag} {...partProps(groupPart)}>
                    {#if groupLabel}<svelte:element this={groupLabel.tag} {...partProps(groupLabel)}>{section.group}</svelte:element>{/if}
                    {@render rows()}
                  </svelte:element>
                {/if}
              {/if}
            {/each}
          </svelte:element>
        {/if}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
