<script lang="ts">
  // The eyedropper button; disabled where the browser has no `EyeDropper`.
  //
  // @stable — follows semver.
  import ColorPickerPart from "./color-picker-part.svelte";
  import type { ColorPickerPartProps } from "./color-picker-context.js";

  let props: ColorPickerPartProps = $props();
</script>

<ColorPickerPart name="eye-dropper" component="ColorPickerEyeDropper" {...props} />
