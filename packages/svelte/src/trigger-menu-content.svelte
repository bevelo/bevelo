<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  /** Props for `TriggerMenuContent`: the panel, in the page only while the menu is open. */
  export interface TriggerMenuContentProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
    /** Keeps the content in the page while the menu is closed. */
    keepMounted?: boolean | undefined;
    children?: Snippet | undefined;
  }
</script>

<script lang="ts">
  import { triggerMenuEditor } from "./trigger-menu-inline.svelte.js";

  let { keepMounted = false, children, ...rest }: TriggerMenuContentProps = $props();
  const scope = triggerMenuEditor();
  const shown = $derived(scope === undefined || scope.open || keepMounted);
</script>

{#if shown}
  <div data-slot="content" {...rest}>{#if children}{@render children()}{/if}</div>
{/if}
