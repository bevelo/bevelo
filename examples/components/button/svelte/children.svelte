<!--
  The Svelte port of components/button/react/children.tsx (button-children): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Button } from "@bevelo/svelte";

  const content = [{ tag: "strong", children: ["Publish"] }, " all changes"];
</script>

<div class="row">
  <Button label="Publish" children={content} />
</div>
