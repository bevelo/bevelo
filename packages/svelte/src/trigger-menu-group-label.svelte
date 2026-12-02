<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  /** Props for `TriggerMenuGroupLabel`: a group's heading. */
  export interface TriggerMenuGroupLabelProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
    children?: Snippet | undefined;
  }
</script>

<script lang="ts">
  let { children, ...rest }: TriggerMenuGroupLabelProps = $props();
</script>

<div data-part="label" data-scope="group" {...rest}>{#if children}{@render children()}{/if}</div>
