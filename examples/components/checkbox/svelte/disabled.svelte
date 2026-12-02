<!--
  The Svelte port of components/checkbox/react/disabled.tsx (checkbox-disabled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Checkbox } from "@bevelo/svelte";
</script>

<div class="stack">
  <Checkbox label="Unavailable option" disabled />
  <Checkbox label="Already agreed" defaultChecked disabled />
</div>
