<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import type { TriggerMenuListState } from "./trigger-menu-inline.svelte.js";

  /** Props for `TriggerMenuStatus`: a status region. Its snippet receives the list's state. */
  export interface TriggerMenuStatusProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
    children?: Snippet<[TriggerMenuListState]> | undefined;
  }
</script>

<script lang="ts">
  import { triggerMenuEditor } from "./trigger-menu-inline.svelte.js";

  let { children, ...rest }: TriggerMenuStatusProps = $props();
  const scope = triggerMenuEditor();
  const listState = $derived(scope?.listState ?? { empty: true, loading: false, query: "", count: 0, status: "idle" as const });
</script>

<div role="status" aria-live="polite" aria-atomic="true" data-part="status" data-slot="trigger-menu-status" {...rest}>{#if children}{@render children(listState)}{:else}{scope?.statusText ?? ""}{/if}</div>
