<!--
  The Svelte port of components/toggle/react/disabled.tsx (toggle-disabled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Toggle } from "@bevelo/svelte";
</script>

<div class="row">
  <Toggle label="Locked on" defaultPressed disabled />
  <Toggle label="Locked off" disabled />
</div>
