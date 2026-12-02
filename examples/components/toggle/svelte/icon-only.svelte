<!--
  The Svelte port of components/toggle/react/icon-only.tsx (toggle-icon-only): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Toggle } from "@bevelo/svelte";

  const star = [{ tag: "span" as const, children: ["★"] }];
</script>

<Toggle icon={star} />
