<!-- The icon wrapper: unlike the other components the icon is a
     rendered description, not a @bevelo/core instance, so there is nothing to
     place and no adapter involved. -->
<script module lang="ts">
  // @stable — follows semver.
  /** Props for `Icon`. */
  export interface IconProps {
    /** The icon's name in `@bevelo/icons`. */
    name: string;
    /** Width and height in pixels. */
    size?: number | undefined;
    /** The stroke width of the glyph. */
    strokeWidth?: number | undefined;
    /** The accessible name; the icon is decorative when left out. */
    label?: string | undefined;
    /** Classes for the wrapping span. */
    class?: string | undefined;
  }
</script>

<script lang="ts">
  import { icon } from "@bevelo/icons";
  import type { IconName } from "@bevelo/icons";
  import { toMarkup } from "@bevelo/core";

  let { name, size, strokeWidth, label, class: className }: IconProps = $props();

  const markup = $derived(
    toMarkup(
      icon(name as IconName, {
        ...(size === undefined ? {} : { size }),
        ...(strokeWidth === undefined ? {} : { strokeWidth }),
        ...(label === undefined ? {} : { label }),
      }),
    ),
  );
</script>

<span data-icon={name} class={className} style="display: inline-flex; line-height: 0">
  {@html markup}
</span>
