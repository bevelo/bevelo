<!--
  The Svelte port of components/password-input/react/basic.tsx (password-input-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { PasswordInput } from "@bevelo/svelte";

  let length = $state(0);

  function changed(next: string): void {
    length = next.length;
  }
</script>

<div class="stack">
  <PasswordInput onChange={changed} />
  <p data-log>{length === 0 ? "empty" : length + " characters typed"}</p>
  <p class="muted">
    The Show/Hide button is part of the component; pressing it keeps the caret in the field.
  </p>
</div>
