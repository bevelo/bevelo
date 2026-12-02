<script lang="ts">
  // The mark on the surface, showing which saturation and brightness are picked.
  //
  // @stable — follows semver.
  import ColorPickerPart from "./color-picker-part.svelte";
  import type { ColorPickerPartProps } from "./color-picker-context.js";

  let props: ColorPickerPartProps = $props();
</script>

<ColorPickerPart name="area-thumb" component="ColorPickerAreaThumb" {...props} />
