<!--
  The Svelte port of components/toggle/react/icon.tsx (toggle-icon): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Toggle } from "@bevelo/svelte";

  const bold = [{ tag: "span" as const, children: ["B"] }];
  const italic = [{ tag: "span" as const, children: ["I"] }];
</script>

<div class="row">
  <Toggle label="Bold" icon={bold} />
  <Toggle label="Italic" icon={italic} />
</div>
