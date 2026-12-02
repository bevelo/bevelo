<script module lang="ts">
  // @stable — follows semver.
  import type { PrimitiveImageCropperOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `ImageCropper`. `zoom`, `offsetX` and `offsetY` are bindable. */
  export interface ImageCropperProps
    extends PrimitiveProps<PrimitiveImageCropperOptions, object, HTMLDivElement> {}
</script>

<script lang="ts">
  // The Svelte adapter for `ImageCropper` on the headless path: the primitive
  // owns the crop machine; the dom probes measure the viewport, capture the
  // pointer and settle drags; Svelte owns the elements.
  import { imageCropperPrimitive, IMAGE_CROPPER_HANDLE_COUNT } from "@bevelo/core";
  import type { CropChange } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  let { zoom = $bindable(), offsetX = $bindable(), offsetY = $bindable(), ...rest }: ImageCropperProps = $props();

  const split = $derived(splitOptions(imageCropperPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(imageCropperPrimitive, () => {
    const report = split.options.onChange;
    return {
      ...split.options,
      zoom,
      offsetX,
      offsetY,
      onChange: (change: CropChange) => {
        zoom = change.zoom;
        offsetX = change.offsetX;
        offsetY = change.offsetY;
        report?.(change);
      },
    };
  }, _uid);

  const root = $derived(handle.part("root"));
  const viewport = $derived(handle.part("viewport"));
  const image = $derived(handle.part("image"));
  const crop = $derived(handle.part("crop"));
  const grid = $derived(handle.part("grid"));
  const controls = $derived(handle.part("controls"));
  const zoomOut = $derived(handle.part("zoom-out"));
  const zoomSlider = $derived(handle.part("zoom-slider"));
  const zoomIn = $derived(handle.part("zoom-in"));
  const previewPart = $derived(handle.part("preview"));
  const grips = $derived(Array.from({ length: IMAGE_CROPPER_HANDLE_COUNT }, (_, index) => index));
  const noop = (): void => {};
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>
    {#if viewport}
      <svelte:element this={viewport.tag} use:bindPartAction={{ handle, name: "viewport", revision: handle.revision }} {...partProps(viewport)}>
        {#if image}<svelte:element this={image.tag} use:bindPartAction={{ handle, name: "image", revision: handle.revision }} {...partProps(image)}></svelte:element>{/if}
        {#if crop}
          <svelte:element this={crop.tag} {...partProps(crop)}>
            {#if grid}<svelte:element this={grid.tag} {...partProps(grid)}></svelte:element>{/if}
            {#each grips as index ("grip:" + index)}
              {@const grip = handle.part("handle", { index })}
              {#if grip}<svelte:element this={grip.tag} {...partProps(grip)}></svelte:element>{/if}
            {/each}
          </svelte:element>
        {/if}
      </svelte:element>
    {/if}
    {#if controls}
      <svelte:element this={controls.tag} {...partProps(controls)}>
        {#if zoomOut}<svelte:element this={zoomOut.tag} {...partProps(zoomOut)}></svelte:element>{/if}
        {#if zoomSlider}<svelte:element this={zoomSlider.tag} {...partProps(zoomSlider, { onchange: noop })}></svelte:element>{/if}
        {#if zoomIn}<svelte:element this={zoomIn.tag} {...partProps(zoomIn)}></svelte:element>{/if}
      </svelte:element>
    {/if}
    {#if previewPart}<svelte:element this={previewPart.tag} {...partProps(previewPart)}></svelte:element>{/if}
  </svelte:element>
{/if}
