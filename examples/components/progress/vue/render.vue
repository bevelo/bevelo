<!--
  The Vue port of components/progress/react/render.tsx (progress-render): the same
  composed parts, with a scoped slot in place of React's render function.
-->
<script setup lang="ts">
  import { Progress, ProgressIndicator, ProgressLabel, ProgressTrack, ProgressValue } from "@bevelo/vue";

  const charge = 18;
</script>

<template>
  <Progress :value="charge" label="Battery" show-label>
    <ProgressLabel>Battery</ProgressLabel>
    <ProgressValue v-slot="state">
      {{ state.status === "complete" ? "Charged" : `${state.text} charged` }}
    </ProgressValue>
    <ProgressTrack>
      <ProgressIndicator :data-variant="charge < 20 ? 'destructive' : undefined" />
    </ProgressTrack>
  </Progress>
</template>
