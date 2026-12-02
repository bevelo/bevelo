<!--
  The Svelte port of components/label/react/basic.tsx (label-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Input, Label } from "@bevelo/svelte";
</script>

<div class="stack">
  <Label label="Email address" for="label-basic-email" />
  <Input id="label-basic-email" type="email" placeholder="you@example.com" />
</div>
