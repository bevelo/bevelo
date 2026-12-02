<script module lang="ts">
  import type { ColorPickerPartProps } from "./color-picker-context.js";

  /** Props for `ColorPickerSwatchItem`. */
  export interface ColorPickerSwatchItemProps extends ColorPickerPartProps {
    /** The colour this item stands for; it must be one of the picker's `presets`. */
    value?: string | undefined;
  }
</script>

<script lang="ts">
  // One preset colour: the kit's button, its selected state, press and keys
  // included. The value names a colour from the picker's `presets`.
  //
  // @stable — follows semver.
  import ColorPickerPart from "./color-picker-part.svelte";
  import { colorPickerScope } from "./color-picker-context.js";

  let { value, ...props }: ColorPickerSwatchItemProps = $props();

  const scope = colorPickerScope("ColorPickerSwatchItem");
  const index = $derived.by(() => {
    const presets = scope.presets();
    const found = value === undefined ? -1 : presets.indexOf(value);
    if (found === -1) {
      throw new Error(
        "<ColorPickerSwatchItem" +
          (value === undefined ? "" : ' value="' + value + '"') +
          "> needs the value of a preset this picker renders. The presets are: " +
          (presets.join(", ") || "none") +
          ". Pass the colour as value, and list it in the picker's presets prop.",
      );
    }
    return found;
  });
</script>

<ColorPickerPart name="swatch-item" component="ColorPickerSwatchItem" {index} {...props} />
