<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import type { TriggerMenuItemsState } from "./trigger-menu-inline.svelte.js";

  /** Props for `TriggerMenuList`: the listbox. Its snippet receives the active trigger session's list state. */
  export interface TriggerMenuListProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
    children?: Snippet<[TriggerMenuItemsState]> | undefined;
  }
</script>

<script lang="ts">
  import { triggerMenuEditor } from "./trigger-menu-inline.svelte.js";

  const closedItemsState: TriggerMenuItemsState = {
    items: [],
    open: false,
    trigger: null,
    argument: null,
    empty: true,
    loading: false,
    query: "",
    count: 0,
    status: "idle",
  };

  let { children, ...rest }: TriggerMenuListProps = $props();
  const scope = triggerMenuEditor();
  const itemsState = $derived(scope?.itemsState ?? closedItemsState);
</script>

<div
  role="listbox"
  data-part="list"
  id={scope === undefined ? undefined : `${scope.id}-list`}
  {...scope?.naming}
  {...rest}
>{#if children}{@render children(itemsState)}{/if}</div>
