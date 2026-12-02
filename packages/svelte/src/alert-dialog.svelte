<script module lang="ts">
  // @stable — follows semver.
  import type { DialogProps } from "./dialog.svelte";

  /** Props for `AlertDialog`. `open` is bindable. */
  export interface AlertDialogProps extends Omit<DialogProps, "alert"> {}
</script>

<script lang="ts">
  // The Svelte adapter for `AlertDialog` on the headless path: the alert case
  // of `Dialog`, not dismissible by default, actions in the panel.
  import Dialog from "./dialog.svelte";

  let { open = $bindable(), ...props }: AlertDialogProps = $props();
</script>

<Dialog {...props} bind:open alert={true} />
