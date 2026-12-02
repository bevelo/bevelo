<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import type { CommandListState } from "./command-inline.svelte.js";

  /** Props for `CommandStatus`: a polite live region. Its snippet receives the list's state. */
  export interface CommandStatusProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
    children?: Snippet<[CommandListState]> | undefined;
  }
</script>

<script lang="ts">
  import { inlineCommand } from "./command-inline.svelte.js";

  let { children, ...rest }: CommandStatusProps = $props();
  const scope = inlineCommand();
  const state = $derived(scope?.state ?? { empty: true, loading: false, count: 0, query: "", status: "idle" });
</script>

<div role="status" aria-live="polite" data-part="status" {...rest}>{#if children}{@render children(state)}{/if}</div>
