<script module lang="ts">
  // @stable — follows semver.
</script>

<script lang="ts">
  // One token's element, carrying its type, id and status.
  import type { HTMLAttributes } from "svelte/elements";
  import { getSegmentToken } from "./token-segments-scope.svelte.js";

  let { children, ...rest }: HTMLAttributes<HTMLSpanElement> = $props();
  const token = getSegmentToken();
  const current = $derived(token?.());
</script>

<span
  data-part="input-token"
  data-token-type={current?.type}
  data-token-id={current?.id}
  data-pending={current?.status === "pending" ? "" : undefined}
  data-error={current?.status === "error" ? "" : undefined}
  {...rest}
>{#if children}{@render children()}{:else}{current?.label}{/if}</span>
