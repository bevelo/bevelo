<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import type { TriggerMenuDataItem } from "@bevelo/core";

  /** Props for `TriggerMenuList`: the listbox. Its snippet receives `{ items }`, the active trigger's items. */
  export interface TriggerMenuListProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
    children?: Snippet<[{ readonly items: readonly TriggerMenuDataItem[] }]> | undefined;
  }
</script>

<script lang="ts">
  import { triggerMenuEditor } from "./trigger-menu-inline.svelte.js";

  let { children, ...rest }: TriggerMenuListProps = $props();
  const scope = triggerMenuEditor();
</script>

<div role="listbox" data-part="list" {...rest}>{#if children}{@render children({ items: scope?.field.items ?? [] })}{/if}</div>
