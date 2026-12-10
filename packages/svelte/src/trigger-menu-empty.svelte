<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import type { TriggerMenuListState } from "./trigger-menu-inline.svelte.js";

  /**
   * Props for `TriggerMenuEmpty`: shown while the active trigger has no items.
   * Its snippet receives the list's state; `when` decides visibility from the
   * state instead (`when={(state) => state.empty && !state.loading}`).
   */
  export interface TriggerMenuEmptyProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
    children?: Snippet<[TriggerMenuListState]> | undefined;
    when?: ((state: TriggerMenuListState) => boolean) | undefined;
  }
</script>

<script lang="ts">
  import { triggerMenuEditor } from "./trigger-menu-inline.svelte.js";

  let { children, when, ...rest }: TriggerMenuEmptyProps = $props();
  const scope = triggerMenuEditor();
  const listState = $derived(scope?.listState ?? { empty: true, loading: false, query: "", count: 0, status: "idle" as const });
  $effect(() => scope?.session.notifyEmptyPart());
  const shown = $derived(when === undefined ? listState.empty : when(listState));
</script>

{#if shown}
  <div data-part="empty" role="status" aria-live="polite" aria-atomic="true" {...rest}>{#if children}{@render children(listState)}{/if}</div>
{/if}
