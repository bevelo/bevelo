<script module lang="ts">
  import type { ColorPickerPartProps } from "./color-picker-context.js";

  /** Props for `ColorPickerChannelInput`. */
  export interface ColorPickerChannelInputProps extends ColorPickerPartProps {
    /** The rgb channel this input edits. */
    channel: "red" | "green" | "blue";
  }

  /** The order the rgb channel inputs are rendered in, which names each part. */
  const CHANNEL_INDEX: Readonly<Record<string, number>> = { red: 0, green: 1, blue: 2 };
</script>

<script lang="ts">
  // A number input for one rgb channel, in the units people read it in: 0 to 255.
  //
  // @stable — follows semver.
  import ColorPickerPart from "./color-picker-part.svelte";

  let { channel, ...props }: ColorPickerChannelInputProps = $props();

  const index = $derived.by(() => {
    const found = CHANNEL_INDEX[channel];
    if (found === undefined) {
      throw new Error(
        '<ColorPickerChannelInput channel="' +
          String(channel) +
          '">: the channel must be "red", "green" or "blue", the three the rgb model has.',
      );
    }
    return found;
  });
</script>

<ColorPickerPart name="channel-input" component="ColorPickerChannelInput" {index} {...props} />
