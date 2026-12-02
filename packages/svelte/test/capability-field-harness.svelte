<script lang="ts">
  import Field from "../src/field.svelte";
</script>

<Field
  id="email"
  label="Email"
  hint="We never share it"
  error="Required"
  invalid
  required
  dir="rtl"
>
  {#snippet labelContent()}<strong>Work email</strong>{/snippet}
  {#snippet children(control)}<input type="email" {...control} />{/snippet}
</Field>
