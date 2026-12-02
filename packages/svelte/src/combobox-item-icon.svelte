<script module lang="ts">
  // @stable — follows semver.
</script>

<script lang="ts">
  // A decorative icon inside a row; `mirror` flips it in right-to-left text.
  import type { HTMLAttributes } from "svelte/elements";

  let { mirror = false, children, ...rest }: HTMLAttributes<HTMLSpanElement> & { mirror?: boolean | undefined } = $props();
</script>

<span data-part="icon" aria-hidden="true" data-mirror={mirror ? "" : undefined} {...rest}>{@render children?.()}</span>
