<!--
  The Vue version of components/textarea/react/states.tsx (textarea-states): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Textarea } from "@bevelo/vue";
</script>

<template>
  <div class="stack">
    <Textarea label="Disabled" disabled default-value="Cannot be edited or focused" />
    <Textarea label="Read-only" read-only default-value="Selectable and copyable, not editable" />
    <div>
      <Textarea
        label="Email"
        id="contact-email"
        required
        invalid
        described-by="contact-email-hint"
        :rows="2"
        default-value="not-an-address"
      />
      <p id="contact-email-hint" class="muted">Enter a full address, including the domain.</p>
    </div>
  </div>
</template>
