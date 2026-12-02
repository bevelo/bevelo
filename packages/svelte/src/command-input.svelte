<script module lang="ts">
  // @stable — follows semver.
  import type { HTMLInputAttributes } from "svelte/elements";

  /** Props for `CommandInput`: the inline list's search field. */
  export type CommandInputProps = HTMLInputAttributes;
</script>

<script lang="ts">
  import { inlineCommand } from "./command-inline.svelte.js";

  let { oninput, ...rest }: CommandInputProps = $props();
  const scope = inlineCommand();
</script>

<input
  type="text"
  role="combobox"
  aria-expanded="true"
  data-part="input"
  {...rest}
  value={scope?.query ?? ""}
  oninput={(event) => {
    scope?.setQuery(event.currentTarget.value);
    oninput?.(event);
  }}
/>
