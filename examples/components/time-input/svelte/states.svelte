<!--
  The Svelte port of components/time-input/react/states.tsx (time-input-states): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { TimeInput } from "@bevelo/svelte";
</script>

<div class="stack">
  <TimeInput label="Disabled" disabled defaultValue={{ hour: 8, minute: 0 }} />
  <TimeInput label="Read-only" readOnly defaultValue={{ hour: 8, minute: 0 }} />
</div>
