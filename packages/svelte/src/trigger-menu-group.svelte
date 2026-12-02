<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  /** Props for `TriggerMenuGroup`: a set of items. */
  export interface TriggerMenuGroupProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
    children?: Snippet | undefined;
  }
</script>

<script lang="ts">
  let { children, ...rest }: TriggerMenuGroupProps = $props();
</script>

<div role="group" data-part="group" {...rest}>{#if children}{@render children()}{/if}</div>
