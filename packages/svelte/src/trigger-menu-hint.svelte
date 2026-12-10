<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  /** Props for `TriggerMenuHint`: help text inside the panel. Without children it shows the session's argument hint. */
  export interface TriggerMenuHintProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
    children?: Snippet | undefined;
  }
</script>

<script lang="ts">
  import { triggerMenuEditor } from "./trigger-menu-inline.svelte.js";

  let { children, ...rest }: TriggerMenuHintProps = $props();
  const scope = triggerMenuEditor();
  const hint = $derived(scope?.state.hint ?? "");
</script>

{#if children !== undefined || hint !== ""}
  <div data-part="hint" aria-hidden="true" {...rest}>{#if children}{@render children()}{:else}{hint}{/if}</div>
{/if}
