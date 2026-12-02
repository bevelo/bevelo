<!--
  The Svelte port of components/field/react/input.tsx (field-input): the host's
  own control, wired to the field's caption and hint through the children snippet.
-->
<script lang="ts">
  import { Field } from "@bevelo/svelte";
</script>

<div data-slot="stack">
  <Field hint="Choose a unique username for your account." parts>
    {#snippet labelContent()}Username{/snippet}
    {#snippet children(control)}
      <input {...control} name="username" placeholder="hollis" autocomplete="username" />
    {/snippet}
  </Field>
</div>
