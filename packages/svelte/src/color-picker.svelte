<script lang="ts">
  // The Svelte adapter for `ColorPicker` on the headless path: the primitive
  // owns the color machine and the pad math (through `startPadSession`); the
  // anchored-panel binding owns positioning and dismissal; Svelte owns the
  // elements. A press on the trigger is not an outside press.
  import { colorPickerPrimitive, createAnchoredPanel } from "@ui-kit/core";
  import { startPadSession } from "@ui-kit/dom";
  import { onDestroy, type Snippet } from "svelte";
  import { usePrimitive, partProps, portal } from "./headless.svelte";

  let {
    value = undefined, defaultValue = undefined, format = undefined,
    disabled = undefined, label = undefined, presets = undefined,
    children = undefined,
    onchange = undefined, onvaluechange = undefined,
    onChange = undefined, onValueChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const handle = usePrimitive(colorPickerPrimitive, () => ({
    value, defaultValue, format, disabled, label, presets,
    startPadSession,
    onChange: onChange ?? onchange,
    onValueChange: onValueChange ?? onvaluechange,
  } as never));

  const api = handle.api as unknown as {
    isOpen(): boolean;
    close(): void;
  };

  let panelNode = $state<HTMLElement | null>(null);
  let triggerNode = $state<HTMLElement | null>(null);

  const panelBinding = createAnchoredPanel({
    isOpen: () => api.isOpen(),
    dismiss: (reason: string, event: Event) => {
      if (
        reason === "outside-press" &&
        triggerNode !== null &&
        event.target instanceof Node &&
        triggerNode.contains(event.target)
      ) {
        return false;
      }
      api.close();
      return true;
    },
  });

  $effect(() => {
    handle.revision;
    panelBinding.sync(panelNode, {
      anchor: triggerNode ?? undefined,
      placement: "bottom-start",
      focusOnOpen: true,
    } as never);
  });

  onDestroy(() => {
    panelBinding.dispose();
    panelNode?.remove();
  });

  const root = $derived(handle.part("root"));
  const row = $derived(handle.part("row"));
  const trigger = $derived(handle.part("trigger"));
  const triggerSwatch = $derived(handle.part("trigger-swatch"));
  const valuePart = $derived(handle.part("value"));
  const panel = $derived(handle.part("panel"));
  const area = $derived(handle.part("area"));
  const areaThumb = $derived(handle.part("area-thumb"));
  const slider = $derived(handle.part("slider"));
  const sliderThumb = $derived(handle.part("slider-thumb"));
  const input = $derived(handle.part("input"));
  const preview = $derived(handle.part("preview"));
  const panelContent = $derived(handle.part("panel-content"));
  const swatches = $derived(handle.part("swatches"));

  const state = $derived(handle.state as { open?: boolean });
  const open = $derived(state.open === true);
  const valueState = $derived((handle.part("value")?.state ?? {}) as { text?: string });
  const colors = $derived((presets as readonly string[] | undefined) ?? []);
  const snippet = $derived(typeof children === "function" ? (children as Snippet) : undefined);
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>
    {#if row}
      <svelte:element this={row.tag} {...partProps(row)}>
        {#if trigger}
          <svelte:element this={trigger.tag} bind:this={triggerNode} {...partProps(trigger)}>
            {#if triggerSwatch}<svelte:element this={triggerSwatch.tag} {...partProps(triggerSwatch)}></svelte:element>{/if}
          </svelte:element>
        {/if}
        {#if valuePart}<svelte:element this={valuePart.tag} {...partProps(valuePart)}>{valueState.text ?? ""}</svelte:element>{/if}
      </svelte:element>
    {/if}
    {#if panel}
      <svelte:element this={panel.tag} bind:this={panelNode} use:portal {...partProps(panel, { style: "position:absolute;margin:0;" })}>
        {#if open}
          <div>
            {#if area}
              <svelte:element this={area.tag} {...partProps(area)}>
                {#if areaThumb}<svelte:element this={areaThumb.tag} {...partProps(areaThumb)}></svelte:element>{/if}
              </svelte:element>
            {/if}
            {#if slider}
              <svelte:element this={slider.tag} {...partProps(slider)}>
                {#if sliderThumb}<svelte:element this={sliderThumb.tag} {...partProps(sliderThumb)}></svelte:element>{/if}
              </svelte:element>
            {/if}
            {#if input}<svelte:element this={input.tag} {...partProps(input)}></svelte:element>{/if}
            {#if swatches}
              <svelte:element this={swatches.tag} {...partProps(swatches)}>
                {#each colors as preset, index (preset + ":" + index)}
                  {@const swatch = handle.part("swatch-item", { index })}
                  {#if swatch}<svelte:element this={swatch.tag} {...partProps(swatch)}></svelte:element>{/if}
                {/each}
              </svelte:element>
            {/if}
            {#if preview}<svelte:element this={preview.tag} {...partProps(preview)}></svelte:element>{/if}
          </div>
        {/if}
        {#if panelContent}<svelte:element this={panelContent.tag} {...partProps(panelContent)}>{#if snippet}{@render snippet()}{/if}</svelte:element>{/if}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
