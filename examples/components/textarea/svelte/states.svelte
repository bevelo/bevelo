<!--
  The Svelte port of components/textarea/react/states.tsx (textarea-states): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Textarea } from "@bevelo/svelte";
</script>

<div class="stack">
  <Textarea label="Disabled" disabled defaultValue="Cannot be edited or focused" />
  <Textarea label="Read-only" readOnly defaultValue="Selectable and copyable, not editable" />
  <div>
    <Textarea
      label="Email"
      id="contact-email"
      required
      invalid
      describedBy="contact-email-hint"
      rows={2}
      defaultValue="not-an-address"
    />
    <p id="contact-email-hint" class="muted">Enter a full address, including the domain.</p>
  </div>
</div>
