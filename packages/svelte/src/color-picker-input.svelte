<script lang="ts">
  // The field that accepts a colour typed as hex, rgb() or hsl().
  //
  // @stable — follows semver.
  import ColorPickerPart from "./color-picker-part.svelte";
  import type { ColorPickerPartProps } from "./color-picker-context.js";

  let props: ColorPickerPartProps = $props();
</script>

<ColorPickerPart name="input" component="ColorPickerInput" {...props} />
