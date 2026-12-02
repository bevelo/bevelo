<!--
  The Svelte port of components/password-input/react/disabled.tsx (password-input-disabled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { PasswordInput } from "@bevelo/svelte";
</script>

<div class="stack">
  <PasswordInput defaultValue="cannot-edit" disabled label="Password" />
  <p class="muted">The wrapper carries data-disabled.</p>
</div>
