<!--
  The Svelte port of components/switch/react/disabled.tsx (switch-disabled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Switch } from "@bevelo/svelte";
</script>

<div class="stack">
  <div class="row">
    <Switch label="Off, disabled" disabled />
    <Switch label="On, disabled" defaultChecked disabled />
  </div>
  <p class="muted">Press either switch: the press is refused before the state changes.</p>
</div>
