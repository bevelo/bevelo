<!--
  The Svelte port of components/password-input/react/controlled.tsx (password-input-controlled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Button, PasswordInput } from "@bevelo/svelte";

  let value = $state("correct horse");

  function changed(next: string): void {
    value = next;
  }
</script>

<div class="stack">
  <PasswordInput {value} label="New password" onChange={changed} />
  <div class="row">
    <Button label="Suggest one" onClick={() => (value = "battery-staple-19")} />
    <Button label="Clear" onClick={() => (value = "")} />
  </div>
  <p data-log>{value === "" ? "empty" : value.length + " characters held by the host"}</p>
</div>
