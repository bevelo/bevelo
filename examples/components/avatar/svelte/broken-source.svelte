<!--
  The Svelte port of components/avatar/react/broken-source.tsx (avatar-broken-source): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Avatar } from "@bevelo/svelte";

  let status = $state("loading");

  function changed(next: string): void {
    status = next;
  }
</script>

<div class="stack">
  <div class="row">
    <Avatar
      src="/a-file-that-is-not-there.png"
      name="Mira Patel"
      onStatusChange={changed}
    />
    <p data-log>image status: {status}</p>
  </div>
  <p class="muted">On a successful image the same log would read loaded.</p>
</div>
