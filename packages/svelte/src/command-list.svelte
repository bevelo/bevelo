<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import type { CommandData } from "@bevelo/core";

  /** What `CommandList`'s snippet receives. */
  export interface CommandListContent {
    readonly items: CommandData;
    readonly highlightedValue?: string | undefined;
  }

  /** Props for `CommandList`: the listbox. Its snippet receives `{ items, highlightedValue }`. */
  export interface CommandListProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
    children?: Snippet<[CommandListContent]> | undefined;
  }
</script>

<script lang="ts">
  import { inlineCommand } from "./command-inline.svelte.js";

  let { children, ...rest }: CommandListProps = $props();
  const scope = inlineCommand();
</script>

<div role="listbox" data-part="list" {...rest}>
  {#if children}{@render children({ items: scope?.items ?? [], highlightedValue: scope?.highlighted })}{/if}
</div>
