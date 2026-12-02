<script module lang="ts">
  // @stable — follows semver.
</script>

<script lang="ts">
  // The text field after the segments: Enter submits, Backspace at its start
  // removes the token before it, Command/Control+Z in an empty field undoes.
  import type { HTMLInputAttributes } from "svelte/elements";
  import { chain, getTokenSegmentsScope } from "./token-segments-scope.svelte.js";

  let { ...rest }: HTMLInputAttributes = $props();
  const scope = getTokenSegmentsScope();
  const disabled = $derived.by(() => {
    scope?.track();
    return scope?.disabled() === true;
  });
  const readOnly = $derived.by(() => {
    scope?.track();
    return scope?.readOnly() === true;
  });

  function register(node: HTMLInputElement) {
    scope?.setEditor(node);
    return { destroy: () => scope?.setEditor(null) };
  }
</script>

<input
  data-part="input-editor"
  {...rest}
  disabled={disabled || undefined}
  readonly={readOnly || undefined}
  use:register
  onkeydown={(event) => {
    chain(rest.onkeydown, event);
    if (event.defaultPrevented || scope === undefined) return;
    const action = scope.store.key(event);
    if (action === undefined) return;
    event.preventDefault();
    if (action.type === "submit") scope.submit();
  }}
/>
