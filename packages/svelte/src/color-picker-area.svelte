<script lang="ts">
  // The saturation/brightness surface: the element a press and the arrow keys act on.
  //
  // @stable — follows semver.
  import ColorPickerPart from "./color-picker-part.svelte";
  import type { ColorPickerPartProps } from "./color-picker-context.js";

  let props: ColorPickerPartProps = $props();
</script>

<ColorPickerPart name="area" component="ColorPickerArea" {...props} />
