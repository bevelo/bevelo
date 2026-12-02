<!--
  The Svelte port of components/progress/react/basic.tsx (progress-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Progress } from "@bevelo/svelte";
</script>

<Progress value={42} label="Uploading report" showValue />
