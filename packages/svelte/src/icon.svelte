<!-- Generated-shaped icon wrapper: unlike the other components the icon is a
     rendered description, not a @ui-kit/core instance, so there is nothing to
     place and no adapter involved. -->
<script lang="ts">
  import { icon } from "@ui-kit/icons";
  import type { IconName } from "@ui-kit/icons";
  import { toMarkup } from "@ui-kit/core";
  import type { IconProps } from "./props";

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
