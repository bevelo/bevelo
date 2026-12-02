<!--
  The Svelte port of components/button/react/icon.tsx (button-icon): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { icon } from "@bevelo/icons";
  import { Button } from "@bevelo/svelte";

  let log = $state("idle");
</script>

<div class="row">
  <Button onClick={() => (log = "downloaded")} children={[icon("download"), " Download"]} />
  <Button onClick={() => (log = "opened")} children={["Open ", icon("external-link")]} />
  <p data-log>last: {log}</p>
</div>
