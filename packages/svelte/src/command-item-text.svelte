<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import type { CommandTextSegment } from "@bevelo/core";

  /** Props for `CommandItemText`: a row's label. Its snippet receives the label split around what the query matched. */
  export interface CommandItemTextProps extends Omit<HTMLAttributes<HTMLSpanElement>, "children"> {
    children?: Snippet<[{ readonly segments: readonly CommandTextSegment[] }]> | undefined;
  }
</script>

<script lang="ts">
  import { commandTextSegments } from "@bevelo/core";
  import { commandItem, inlineCommand } from "./command-inline.svelte.js";

  let { children, ...rest }: CommandItemTextProps = $props();
  const scope = inlineCommand();
  const item = commandItem();
  const label = $derived(item?.label() ?? "");
  const segments = $derived(commandTextSegments(label, scope?.query ?? ""));
</script>

<span data-part="option-label" {...rest}>{#if children}{@render children({ segments })}{:else}{label}{/if}</span>
