<script module lang="ts">
  // Internal: `Command` renders this in its inline mode.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import type { InlineCommandOptions } from "./command-inline.svelte.js";

  /** Props for the inline list's region. */
  export interface CommandInlineProps extends InlineCommandOptions, Omit<HTMLAttributes<HTMLDivElement>, "onInput" | "children"> {
    label?: string | undefined;
    children?: Snippet | undefined;
  }
</script>

<script lang="ts">
  import { InlineCommandScope, provideInlineCommand } from "./command-inline.svelte.js";
  import type { CommandApi } from "./command-inline.svelte.js";

  let {
    query = $bindable(), label = "Command", items, status, pages, page, filter,
    onRun, onInput, onHighlight, onPagesChange, onPageChange, children, ...rest
  }: CommandInlineProps = $props();

  const scope = new InlineCommandScope(() => ({
    query, items, status, pages, page, filter, onRun, onHighlight, onPagesChange, onPageChange,
    onInput: (text: string) => {
      if (query !== undefined) query = text;
      onInput?.(text);
    },
  }));
  provideInlineCommand(scope);

  /** The list's api: query, highlight, pages, run and focus. */
  export function api(): CommandApi {
    return scope.api;
  }

  let root = $state<HTMLDivElement>();
  $effect(() => {
    scope.root = root;
  });
</script>

<div {...rest} bind:this={root} role="region" aria-label={label} data-slot="command" onkeydown={scope.keydown}>
  {#if children}{@render children()}{/if}
</div>
