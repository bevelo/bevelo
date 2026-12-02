<!--
  The Vue version of components/autocomplete/react/form.tsx (autocomplete-form): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Autocomplete } from "@bevelo/vue";

  const fruits = [
    "Apple", "Apricot", "Avocado", "Banana", "Blackberry", "Blueberry", "Cherry", "Grape",
    "Lemon", "Mango", "Orange", "Peach", "Pear", "Pineapple", "Strawberry",
  ];
  const log = ref("");

  function submitted(event: Event): void {
    const data = [...new FormData(event.currentTarget as HTMLFormElement)].map(
      ([name, value]) => `${name}=${String(value)}`,
    );
    log.value = `Submitted ${data.join("&")}`;
  }
</script>

<template>
  <form id="order" data-slot="stack" @submit.prevent="submitted">
    <Autocomplete
      label="Fruit"
      show-label
      name="fruit"
      form="order"
      required
      default-value="Apple"
      :options="fruits"
      empty-text="No fruits found."
    />
    <p>Any fruit, listed or not.</p>
    <div data-slot="row">
      <button type="submit" data-variant="solid">Submit</button>
      <button type="reset">Reset</button>
    </div>
    <p data-log>{{ log }}</p>
  </form>
</template>
