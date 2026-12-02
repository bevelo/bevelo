<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  /** Props for `TriggerMenuHint`: help text inside the panel. */
  export interface TriggerMenuHintProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
    children?: Snippet | undefined;
  }
</script>

<script lang="ts">
  let { children, ...rest }: TriggerMenuHintProps = $props();
</script>

<div data-part="hint" {...rest}>{#if children}{@render children()}{/if}</div>
