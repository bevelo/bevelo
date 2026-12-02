<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  /** Props for `CommandGroupLabel`: a group's heading. */
  export interface CommandGroupLabelProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
    children?: Snippet | undefined;
  }
</script>

<script lang="ts">
  let { children, ...rest }: CommandGroupLabelProps = $props();
</script>

<div data-part="group-label" {...rest}>{#if children}{@render children()}{/if}</div>
