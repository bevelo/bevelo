<script module lang="ts">
  // @stable — follows semver.
</script>

<script lang="ts">
  // Gives the parts inside one token that token.
  import type { Snippet } from "svelte";
  import type { SegmentToken } from "@bevelo/core";
  import { setSegmentToken } from "./token-segments-scope.svelte.js";

  let { token, children }: { token: SegmentToken; children: Snippet } = $props();
  setSegmentToken(() => token);
</script>

{@render children()}
