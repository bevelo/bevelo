<!--
  The Svelte port of components/button/react/pending.tsx (button-pending): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Button } from "@bevelo/svelte";

  let saved = $state(0);

  async function save(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    saved += 1;
  }
</script>

<div class="stack">
  <div class="row">
    <Button label="Save" onClick={save} />
  </div>
  <p data-log>{saved === 0 ? "nothing saved yet" : "saved " + saved + " times"}</p>
</div>
