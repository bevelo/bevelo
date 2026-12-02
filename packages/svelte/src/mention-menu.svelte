<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { MentionItem, PrimitiveMentionMenuOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** One suggestion row's state, as the `item` snippet receives it. */
  export interface MentionMenuItemState {
    readonly index: number;
    readonly highlighted: boolean;
    readonly disabled: boolean;
  }

  /** Props for `MentionMenu`. `text` is bindable. */
  export interface MentionMenuProps
    extends PrimitiveProps<
      PrimitiveMentionMenuOptions,
      {
        /** Renders a suggestion's content in place of its label text. */
        item?: Snippet<[MentionItem, MentionMenuItemState]> | undefined;
        /** Text shown when no suggestion matches. */
        emptyText?: string | Snippet | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `MentionMenu` on the headless path: the primitive
  // owns the trigger detection, the filter machine and the text commits; the
  // caret panel positions the list at the caret; Svelte owns the field and the
  // rows. Text flows both ways: a commit token writes the machine's text into
  // the field, a controlled host text writes back into the machine.
  import { mentionMenuPrimitive } from "@bevelo/core";
  import type { PrimitiveMentionMenuApi } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, portal, splitOptions } from "./headless.svelte.js";
  import { bound } from "./bound.svelte.js";
  import Describe from "./describe.svelte";

  let { text = $bindable(), item, emptyText = "No matches", ...rest }: MentionMenuProps = $props();

  const split = $derived(splitOptions(mentionMenuPrimitive, rest));
  const textBound = bound(text);

  const _uid = $props.id();
  const handle = usePrimitive(mentionMenuPrimitive, () => {
    const report = split.options.onTextChange;
    return {
      ...split.options,
      text: textBound.option(text),
      defaultText: text ?? split.options.defaultText,
      onTextChange: (next: string) => {
        textBound.reported(next);
        text = next;
        report?.(next);
      },
    };
  }, _uid);

  const primitive = handle.api;

  /** The primitive's api: `isOpen`, `text`, `focus`, the rows and the rest, while mounted. */
  export function api(): PrimitiveMentionMenuApi {
    return primitive;
  }

  const root = $derived(handle.part("root"));
  const input = $derived(handle.part("input"));
  const panel = $derived(handle.part("panel"));
  const statusPart = $derived(handle.part("status"));
  const emptyPart = $derived(handle.part("empty"));
  const listPart = $derived(handle.part("list"));

  const entries = $derived.by(() => {
    handle.revision;
    return primitive.entries();
  });
  const sections = $derived.by(() => {
    handle.revision;
    return primitive.sections();
  });
  const fieldTag = $derived(split.options.field === "input" ? "input" : "textarea");
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>
    {#if input}
      <svelte:element this={fieldTag} use:bindPartAction={{ handle, name: "input", revision: handle.revision }} {...partProps(input, { onchange: () => {} })}></svelte:element>
    {/if}
    {#if panel}
      <svelte:element this={panel.tag} use:portal use:bindPartAction={{ handle, name: "panel", revision: handle.revision }} {...partProps(panel)}>
        {#if statusPart}<svelte:element this={statusPart.tag} {...partProps(statusPart)}>{split.options.status ?? ""}</svelte:element>{/if}
        {#if emptyPart}<svelte:element this={emptyPart.tag} {...partProps(emptyPart)}>{#if typeof emptyText === "function"}{@render emptyText()}{:else}{emptyText}{/if}</svelte:element>{/if}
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
                      {@const itemState = itemPart.state as unknown as MentionMenuItemState}
                      <svelte:element this={itemPart.tag} use:bindPartAction={{ handle, name: "item", address, revision: handle.revision }} {...partProps(itemPart)}>{#if iconPart && entry.item.icon !== undefined}<svelte:element this={iconPart.tag} {...partProps(iconPart)}><Describe node={entry.item.icon} /></svelte:element>{/if}{#if labelNode}<svelte:element this={labelNode.tag} {...partProps(labelNode)}>{#if item}{@render item(entry.item, itemState)}{:else}{entry.item.label}{/if}</svelte:element>{:else if item}{@render item(entry.item, itemState)}{:else}{entry.item.label}{/if}{#if hint}<svelte:element this={hint.tag} {...partProps(hint)}>{entry.item.description ?? ""}</svelte:element>{/if}</svelte:element>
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
