<!--
  The Svelte port of components/input/react/invalid.tsx (input-invalid): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Input } from "@bevelo/svelte";

  let value = $state("not-an-address");
  const invalid = $derived(!value.includes("@"));

  function changed(next: string): void {
    value = next;
  }
</script>

<div class="stack">
  <Input
    label="Contact email"
    type="email"
    value={value}
    invalid={invalid}
    describedBy={invalid ? "contact-email-error" : ""}
    onChange={changed}
  />
  {#if invalid}
    <p class="muted" id="contact-email-error">Enter an address containing @.</p>
  {:else}
    <p class="muted">Address looks plausible.</p>
  {/if}
</div>
