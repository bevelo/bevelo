<script lang="ts">
  // The canvas under the surface, for a host that paints a gamut.
  //
  // @stable — follows semver.
  import ColorPickerPart from "./color-picker-part.svelte";
  import type { ColorPickerPartProps } from "./color-picker-context.js";

  let props: ColorPickerPartProps = $props();
</script>

<ColorPickerPart name="area-canvas" component="ColorPickerAreaCanvas" {...props} />
