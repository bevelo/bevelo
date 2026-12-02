<script lang="ts">
  import TreeGrid, { type TreeGridProps } from "../src/tree-grid.svelte";

  let props: TreeGridProps = $props();
  const none: string[] = [];
</script>

<TreeGrid {...props} bind:expanded={() => none, () => {}} />
