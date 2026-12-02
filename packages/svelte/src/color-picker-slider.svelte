<script module lang="ts">
  import type { ColorPickerPartProps } from "./color-picker-context.js";

  /** Props for `ColorPickerSlider`. */
  export interface ColorPickerSliderProps extends ColorPickerPartProps {
    /** The channel this track drives: the hue strip (the default) or the alpha ramp. */
    channel?: "hue" | "alpha" | undefined;
  }
</script>

<script lang="ts">
  // A track for one colour channel. Hue and alpha compose identically, so the
  // channel is a prop rather than a second component.
  //
  // @stable — follows semver.
  import ColorPickerPart from "./color-picker-part.svelte";

  let { channel, ...props }: ColorPickerSliderProps = $props();
</script>

<ColorPickerPart name={channel === "alpha" ? "alpha-slider" : "slider"} component="ColorPickerSlider" {...props} />
