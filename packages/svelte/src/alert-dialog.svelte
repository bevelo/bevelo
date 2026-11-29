<script lang="ts">
  // The Svelte adapter for `AlertDialog` on the headless path: the alert case
  // of `Dialog` — not dismissible by default, actions in the panel.
  import Dialog from "./dialog.svelte";

  let props: Record<string, unknown> = $props();
</script>

<Dialog {...props} alert={true} />
