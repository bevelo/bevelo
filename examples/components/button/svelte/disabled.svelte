<!--
  The Svelte port of components/button/react/disabled.tsx (button-disabled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Button } from "@bevelo/svelte";
</script>

<div class="row">
  <Button label="Submit" disabled />
  <Button label="Why not?" disabled focusableWhenDisabled />
</div>
