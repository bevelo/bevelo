<script module lang="ts">
  // @stable — follows semver.
</script>

<script lang="ts">
  // Removes the token it sits in and returns focus to the editor.
  import type { HTMLButtonAttributes } from "svelte/elements";
  import { chain, getSegmentToken, getTokenSegmentsScope } from "./token-segments-scope.svelte.js";

  let { children, ...rest }: HTMLButtonAttributes = $props();
  const scope = getTokenSegmentsScope();
  const token = getSegmentToken();
  const locked = $derived.by(() => {
    scope?.track();
    return scope?.disabled() === true || scope?.readOnly() === true;
  });
</script>

<button
  type="button"
  data-part="input-token-remove"
  aria-label={token ? `Remove ${token().label}` : undefined}
  disabled={locked || undefined}
  {...rest}
  onclick={(event) => {
    chain(rest.onclick, event);
    const id = token?.().id;
    if (event.defaultPrevented || scope === undefined || id === undefined) return;
    scope.store.removeToken(id);
    scope.focusEditor();
  }}
>{#if children}{@render children()}{:else}×{/if}</button>
