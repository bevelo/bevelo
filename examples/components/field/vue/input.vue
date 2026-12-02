<!--
  The Vue version of components/field/react/input.tsx (field-input): the host's
  own control, wired to the field's caption and hint through the scoped slot.
-->
<script setup lang="ts">
  import { Field } from "@bevelo/vue";
</script>

<template>
  <div data-slot="stack">
    <Field hint="Choose a unique username for your account." parts>
      <template #label>Username</template>
      <template #default="{ control }">
        <input v-bind="control" name="username" placeholder="hollis" autocomplete="username" />
      </template>
    </Field>
  </div>
</template>
