<!--
  The Svelte port of components/number-input/react/states.tsx (number-input-states): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { NumberInput } from "@bevelo/svelte";
</script>

<div class="stack">
  <NumberInput label="Disabled quantity" defaultValue={5} disabled />
  <p class="muted">disabled: no focus, no steps.</p>
  <NumberInput label="Read-only tax rate" defaultValue={20} readOnly />
  <p class="muted">readOnly: focusable, value kept, still refuses steps.</p>
</div>
