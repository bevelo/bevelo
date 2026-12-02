<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  /** Props for `CommandItemIcon`: a row's icon, hidden from assistive technology. */
  export interface CommandItemIconProps extends Omit<HTMLAttributes<HTMLSpanElement>, "children"> {
    /** Marks the icon `data-mirror`, which stylesheets flip in right-to-left text. */
    mirror?: boolean | undefined;
    children?: Snippet | undefined;
  }
</script>

<script lang="ts">
  let { mirror = false, children, ...rest }: CommandItemIconProps = $props();
</script>

<span data-part="item-icon" aria-hidden="true" data-mirror={mirror ? "" : undefined} {...rest}>{#if children}{@render children()}{/if}</span>
