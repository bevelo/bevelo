<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  /** Props for `TriggerMenuItemIcon`: an item's icon, hidden from assistive technology. */
  export interface TriggerMenuItemIconProps extends Omit<HTMLAttributes<HTMLSpanElement>, "children"> {
    /** Marks the icon `data-mirror`, for a stylesheet that flips it in right-to-left text. */
    mirror?: boolean | undefined;
    children?: Snippet | undefined;
  }
</script>

<script lang="ts">
  let { mirror = false, children, ...rest }: TriggerMenuItemIconProps = $props();
</script>

<span data-part="icon" aria-hidden="true" data-mirror={mirror ? "" : undefined} {...rest}>{#if children}{@render children()}{/if}</span>
