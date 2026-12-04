<!--
  The Vue version of components/textarea/react/basic.tsx (textarea-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Field, Textarea } from "@bevelo/vue";
</script>

<template>
  <Field label="Message">
    <Textarea name="message" placeholder="Type your message here…" />
  </Field>
</template>
