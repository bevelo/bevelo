<!--
  The Svelte port of components/label/react/disabled.tsx (label-disabled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Input, Label } from "@bevelo/svelte";
</script>

<div class="stack">
  <Label label="Account number" for="label-disabled-account" disabled />
  <Input id="label-disabled-account" defaultValue="GB29 NWBK 6016 1331" disabled />
</div>
