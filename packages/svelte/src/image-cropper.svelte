<script lang="ts">
  // The Svelte adapter for `ImageCropper` on the headless path: the primitive
  // owns the crop machine; the dom probes measure the viewport, capture the
  // pointer and settle drags; Svelte owns the elements. The measure is the
  // adapter's: viewport box plus the image's natural size, re-run each commit.
  import { imageCropperPrimitive, IMAGE_CROPPER_HANDLE_COUNT } from "@ui-kit/core";
  import {
    imageCropperAnchor,
    imageCropperCaptureViewport,
    imageCropperReleaseViewport,
    imageCropperViewportSize,
  } from "@ui-kit/dom";
  import { onMount } from "svelte";
  import { usePrimitive, partProps } from "./headless.svelte";

  let {
    src = undefined, minZoom = undefined, maxZoom = undefined, disabled = undefined,
    label = undefined, shape = undefined, preview = undefined, aspect = undefined,
    zoom = undefined, offsetX = undefined, offsetY = undefined, id = undefined,
    onchange = undefined, oncropchange = undefined,
    onChange = undefined, onCropChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const handle = usePrimitive(imageCropperPrimitive, () => ({
    src, minZoom, maxZoom, disabled, label, shape, preview,
    wheelNative: true,
    aspect, zoom, offsetX, offsetY,
    onChange: onChange ?? onchange,
    onCropChange: onCropChange ?? oncropchange,
    measureViewport: imageCropperViewportSize,
    measureAnchor: imageCropperAnchor,
    captureViewport: imageCropperCaptureViewport,
    releaseViewport: imageCropperReleaseViewport,
  } as never));

  const api = handle.api as {
    measure(viewport: { width: number; height: number }, image?: { width: number; height: number }): void;
    report(): void;
  };

  let viewportNode = $state<HTMLElement | null>(null);
  let imageNode = $state<HTMLImageElement | null>(null);

  $effect(() => {
    handle.revision;
    const rect = viewportNode?.getBoundingClientRect();
    api.measure(
      { width: rect?.width ?? 0, height: rect?.height ?? 0 },
      imageNode === null ? undefined : { width: imageNode.naturalWidth, height: imageNode.naturalHeight },
    );
  });

  let reported = false;
  onMount(() => {
    if (reported) return;
    reported = true;
    api.report();
  });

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
  <svelte:element this={root.tag} {...partProps(root, { ...rest, ...(id !== undefined ? { id } : {}) })}>
    {#if viewport}
      <svelte:element this={viewport.tag} bind:this={viewportNode} {...partProps(viewport)}>
        {#if image}<svelte:element this={image.tag} bind:this={imageNode} {...partProps(image)}></svelte:element>{/if}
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
