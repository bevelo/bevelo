<!--
  The Svelte port of components/field/react/invalid.tsx (field-invalid): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Field } from "@bevelo/svelte";
  import type { Child } from "@bevelo/core";

  let value = $state("4242");
  const invalid = $derived(value.length < 16);

  const children = $derived<Child[]>([
    {
      tag: "input",
      attrs: {
        id: "card-number",
        name: "card-number",
        inputmode: "numeric",
        autocomplete: "cc-number",
        "aria-invalid": invalid ? "true" : undefined,
        "aria-describedby": invalid
          ? "card-number-hint card-number-error"
          : "card-number-hint",
      },
      on: {
        input: (event) => {
          if (event.target instanceof HTMLInputElement) {
            value = event.target.value;
          }
        },
      },
    },
  ]);
</script>

<Field
  id="card-number"
  label="Card number"
  hint="16 digits, no spaces."
  error={invalid ? "That is not 16 digits." : ""}
  {invalid}
  {children}
/>
