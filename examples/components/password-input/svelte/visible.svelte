<!--
  The Svelte port of components/password-input/react/visible.tsx (password-input-visible): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { PasswordInput } from "@bevelo/svelte";
</script>

<div class="stack">
  <PasswordInput defaultValue="trial-code-4821" visible label="Trial password" />
  <p class="muted">
    Only the starting state comes from the prop; after mount the toggle belongs to the
    user.
  </p>
</div>
