<script lang="ts">
  // The Svelte adapter for `Command` on the headless path: the primitive owns
  // the filter machine, the groups and the keyboard contract; the focus layer
  // owns dismissal; Svelte owns the palette. The input's live value is the
  // machine's: a rejected edit never lands in the DOM.
  import { commandPrimitive } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import { type Snippet } from "svelte";
  import { bindPartAction, usePrimitive, partProps, portal } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  const NO_GROUPS: readonly never[] = [];

  let {
    open = undefined, defaultOpen = undefined, query = undefined,
    placeholder = undefined, label = undefined, groups = NO_GROUPS,
    filter = undefined, id = undefined, idSeed = undefined,
    shortcuts = undefined, openShortcut = "", children = undefined,
    onrun = undefined, onopenchange = undefined, oninput = undefined, onquerychange = undefined,
    onRun = undefined, onOpenChange = undefined, onInput = undefined, onQueryChange = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(commandPrimitive, () => ({
    open, defaultOpen, query, placeholder, label, groups, filter, shortcuts, openShortcut, id, idSeed,
    onRun: onRun ?? onrun,
    onOpenChange: onOpenChange ?? onopenchange,
    onInput: onInput ?? oninput,
    onQueryChange: onQueryChange ?? onquerychange,
  } as never), _uid);

  const api = handle.api as unknown as {
    matches(): readonly { group: { id: string; label: string }; items: readonly { id: string; label: string; shortcut?: string; icon?: readonly Child[] }[] }[];
    count(): number;
  };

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
  const countText = $derived(
    total === 0 ? "No commands" : total === 1 ? "1 command" : String(total) + " commands",
  );
  const snippet = $derived(typeof children === "function" ? (children as Snippet) : undefined);
</script>

{#if root}
  <svelte:element this={root.tag} use:portal use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, rest)}>
    {#if input}<svelte:element this={input.tag} use:bindPartAction={{ handle: handle as never, name: "input", revision: handle.revision }} {...partProps(input, { onchange: () => {} })}></svelte:element>{/if}
    {#if status}<svelte:element this={status.tag} {...partProps(status)}>{#if total > 0}{countText}{/if}</svelte:element>{/if}
    {#if list}
      <svelte:element this={list.tag} {...partProps(list)}>
        {#each matched as match, groupIndex (match.group.id)}
          {@const group = handle.part("group", { index: groupIndex })}
          {@const heading = handle.part("group-label", { index: groupIndex })}
          {#if group}
            <svelte:element this={group.tag} {...partProps(group)}>
              {#if heading}<svelte:element this={heading.tag} {...partProps(heading)}>{match.group.label}</svelte:element>{/if}
              {#each match.items as item, itemIndex (item.id)}
                {@const address = { index: itemIndex, scope: String(groupIndex) }}
                {@const option = handle.part("option", address)}
                {@const iconPart = handle.part("item-icon", address)}
                {@const labelNode = handle.part("option-label", address)}
                {@const shortcutPart = handle.part("option-shortcut", address)}
                {#if option}
                  <svelte:element this={option.tag} use:bindPartAction={{ handle: handle as never, name: "option", address, revision: handle.revision }} {...partProps(option)}>{#if iconPart && item.icon !== undefined}<svelte:element this={iconPart.tag} {...partProps(iconPart)}>{#each item.icon as child}<Describe node={child} />{/each}</svelte:element>{/if}{#if labelNode}<svelte:element this={labelNode.tag} {...partProps(labelNode)}>{item.label}</svelte:element>{:else}{item.label}{/if}{#if shortcutPart}<svelte:element this={shortcutPart.tag} {...partProps(shortcutPart)}>{item.shortcut ?? ""}</svelte:element>{/if}</svelte:element>
                {/if}
              {/each}
            </svelte:element>
          {/if}
        {/each}
        {#if total === 0 && empty}<svelte:element this={empty.tag} {...partProps(empty)}>No commands found</svelte:element>{/if}
      </svelte:element>
    {/if}
    <div data-slot="panel-content" style="display:contents">{#if snippet}{@render snippet()}{/if}</div>
  </svelte:element>
{/if}
