<!--
  The Vue version of components/avatar/react/sizes.tsx (avatar-sizes): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Avatar } from "@bevelo/vue";

  // An inline SVG so the example does not depend on the network or on a file.
  const portrait =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='64'%3E%3Crect width='64' height='64' fill='%234b6cb0'/%3E%3Ccircle cx='32' cy='24' r='12' fill='%23ffffff'/%3E%3C/svg%3E";
</script>

<template>
  <div class="row">
    <Avatar :src="portrait" name="Ada Lovelace" size="sm" :loading="false" />
    <Avatar :src="portrait" name="Ada Lovelace" size="md" />
    <Avatar :src="portrait" name="Ada Lovelace" size="lg" />
  </div>
</template>
