<script module lang="ts">
  import type { Snippet } from "svelte";
  import type { CommandItem, PrimitiveCommandOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** One command row's state, as the `item` snippet receives it. */
  export interface CommandOptionState {
    readonly id: string;
    readonly label: string;
    readonly groupIndex: number;
    readonly itemIndex: number;
    readonly active: boolean;
    readonly disabled: boolean;
    readonly shortcut: string;
  }

  /** Props for `Command`. `open` and `query` are bindable. */
  export interface CommandProps
    extends PrimitiveProps<
      PrimitiveCommandOptions,
      {
        /** Renders a command row's content in place of its label text. */
        item?: Snippet<[CommandItem, CommandOptionState]> | undefined;
        /** Text shown when no command matches. */
        emptyText?: string | Snippet | undefined;
        /** The live status text for the number of matching commands. */
        countLabel?: ((count: number) => string) | undefined;
        /** Host content rendered after the list, inside the palette. */
        children?: Snippet | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Command` on the headless path: the primitive owns
  // the filter machine, the groups and the keyboard contract; the focus layer
  // owns dismissal; Svelte owns the palette. The input's live value is the
  // machine's: a rejected edit never lands in the DOM.
  import { commandPrimitive } from "@bevelo/core";
  import type { CommandDismissReason } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, portal, splitOptions } from "./headless.svelte.js";
  import { bound } from "./bound.svelte.js";
  import Describe from "./describe.svelte";

  let {
    open = $bindable(), query = $bindable(), item, emptyText = "No commands found",
    countLabel = (count: number) => (count === 1 ? "1 command" : String(count) + " commands"),
    children, ...rest
  }: CommandProps = $props();

  const split = $derived(splitOptions(commandPrimitive, rest));

  const openBound = bound(open);
  // The palette starts with an empty field, so only a non-empty starting query
  // is the host's.
  const queryBound = bound(query === undefined ? undefined : "");

  const _uid = $props.id();
  const handle = usePrimitive(commandPrimitive, () => {
    const reportOpen = split.options.onOpenChange;
    const reportInput = split.options.onInput ?? split.options.onQueryChange;
    return {
      ...split.options,
      open: openBound.option(open),
      defaultOpen: open ?? split.options.defaultOpen,
      query: queryBound.option(query),
      onOpenChange: (next: boolean, reason: CommandDismissReason) => {
        openBound.reported(next);
        open = next;
        reportOpen?.(next, reason);
      },
      onInput: (text: string) => {
        queryBound.reported(text);
        query = text;
        reportInput?.(text);
      },
      onQueryChange: undefined,
    };
  }, _uid);

  const api = handle.api;

  // Closing clears the field without a typing report; the binding still
  // follows the field.
  $effect(() => {
    handle.revision;
    if (queryBound.hostOwned) return;
    const text = api.query();
    if (text !== query) {
      queryBound.reported(text);
      query = text;
    }
  });

  const root = $derived(handle.part("root"));
  const input = $derived(handle.part("input"));
  const status = $derived(handle.part("status"));
  const empty = $derived(handle.part("empty"));
  const list = $derived(handle.part("list"));

  const total = $derived.by(() => {
    handle.revision;
    return api.count();
  });
  const matched = $derived.by(() => {
    handle.revision;
    return api.matches();
  });
</script>

{#if root}
  <svelte:element this={root.tag} use:portal use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>
    {#if input}<svelte:element this={input.tag} use:bindPartAction={{ handle, name: "input", revision: handle.revision }} {...partProps(input, { onchange: () => {} })}></svelte:element>{/if}
    {#if status}<svelte:element this={status.tag} {...partProps(status)}>{#if total > 0}{countLabel(total)}{/if}</svelte:element>{/if}
    {#if list}
      <svelte:element this={list.tag} {...partProps(list)}>
        {#each matched as match, groupIndex (match.group.id)}
          {@const group = handle.part("group", { index: groupIndex })}
          {@const heading = handle.part("group-label", { index: groupIndex })}
          {#if group}
            <svelte:element this={group.tag} {...partProps(group)}>
              {#if heading}<svelte:element this={heading.tag} {...partProps(heading)}>{match.group.label}</svelte:element>{/if}
              {#each match.items as entry, itemIndex (entry.id)}
                {@const address = { index: itemIndex, scope: String(groupIndex) }}
                {@const option = handle.part("option", address)}
                {@const iconPart = handle.part("item-icon", address)}
                {@const labelNode = handle.part("option-label", address)}
                {@const shortcutPart = handle.part("option-shortcut", address)}
                {#if option}
                  {@const optionState = option.state as unknown as CommandOptionState}
                  <svelte:element this={option.tag} use:bindPartAction={{ handle, name: "option", address, revision: handle.revision }} {...partProps(option)}>{#if iconPart && entry.icon !== undefined}<svelte:element this={iconPart.tag} {...partProps(iconPart)}>{#each entry.icon as child}<Describe node={child} />{/each}</svelte:element>{/if}{#if labelNode}<svelte:element this={labelNode.tag} {...partProps(labelNode)}>{#if item}{@render item(entry, optionState)}{:else}{entry.label}{/if}</svelte:element>{:else if item}{@render item(entry, optionState)}{:else}{entry.label}{/if}{#if shortcutPart}<svelte:element this={shortcutPart.tag} {...partProps(shortcutPart)}>{entry.shortcut ?? ""}</svelte:element>{/if}</svelte:element>
                {/if}
              {/each}
            </svelte:element>
          {/if}
        {/each}
        {#if total === 0 && empty}<svelte:element this={empty.tag} {...partProps(empty)}>{#if typeof emptyText === "function"}{@render emptyText()}{:else}{emptyText}{/if}</svelte:element>{/if}
      </svelte:element>
    {/if}
    <div data-slot="panel-content" style="display:contents">{#if children}{@render children()}{/if}</div>
  </svelte:element>
{/if}
