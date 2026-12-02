<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { PrimitiveColorPickerOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `ColorPicker`. `value` is bindable. */
  export interface ColorPickerProps
    extends PrimitiveProps<
      PrimitiveColorPickerOptions,
      {
        /**
         * Extra content at the end of the panel; with `parts`, the
         * `ColorPicker*` part components that make up the picker.
         */
        children?: Snippet | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `ColorPicker` on the headless path: the primitive
  // owns the color machine and the pad math (through `startPadSession`); the
  // anchored-panel binding owns positioning and dismissal; Svelte owns the
  // elements. A press on the trigger is not an outside press.
  //
  // With `parts` the picker is the composition root: the kit's group box,
  // setting the instance in context for the part components its children place.
  // The switch is a prop because `children` already means panel content in the
  // whole form.
  import { colorPickerPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, portal, splitOptions } from "./headless.svelte.js";
  import { buildColorPickerApi, setColorPickerScope } from "./color-picker-context.js";
  import type { ColorPickerApi } from "./color-picker-context.js";

  const NO_PRESETS: readonly string[] = [];

  let { value = $bindable(), children, ...rest }: ColorPickerProps = $props();

  const split = $derived(splitOptions(colorPickerPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(colorPickerPrimitive, () => {
    const report = split.options.onChange;
    return {
      ...split.options,
      value,
      onChange: (next: string) => {
        value = next;
        report?.(next);
      },
    };
  }, _uid);

  let rootElement: HTMLElement | null = $state(null);
  const pickerApi = buildColorPickerApi(handle.api, () => rootElement);

  /** The picker's api: the primitive's, plus `setValue` and `focus`. */
  export function api(): ColorPickerApi {
    return pickerApi;
  }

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

  const rootState = $derived(handle.state as { open?: boolean });
  const open = $derived(rootState.open === true);
  const valueState = $derived((valuePart?.state ?? {}) as { text?: string });
  const colors = $derived(split.options.presets ?? NO_PRESETS);
  const composed = $derived(split.options.parts === true);
  setColorPickerScope({ handle, presets: () => colors });
</script>

{#if root && composed}
  <svelte:element this={root.tag} bind:this={rootElement} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>
    {#if children}{@render children()}{/if}
  </svelte:element>
{:else if root}
  <svelte:element this={root.tag} bind:this={rootElement} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>
    {#if row}
      <svelte:element this={row.tag} {...partProps(row)}>
        {#if trigger}
          <svelte:element this={trigger.tag} use:bindPartAction={{ handle, name: "trigger", revision: handle.revision }} {...partProps(trigger)}>
            {#if triggerSwatch}<svelte:element this={triggerSwatch.tag} {...partProps(triggerSwatch)}></svelte:element>{/if}
          </svelte:element>
        {/if}
        {#if valuePart}<svelte:element this={valuePart.tag} {...partProps(valuePart)}>{valueState.text ?? ""}</svelte:element>{/if}
      </svelte:element>
    {/if}
    {#if panel}
      <svelte:element this={panel.tag} use:portal use:bindPartAction={{ handle, name: "panel", revision: handle.revision }} {...partProps(panel, { style: "position:fixed;left:0;top:0;margin:0;" })}>
        {#if open}
          <div>
            {#if area}
              <svelte:element this={area.tag} use:bindPartAction={{ handle, name: "area", revision: handle.revision }} {...partProps(area)}>
                {#if areaThumb}<svelte:element this={areaThumb.tag} {...partProps(areaThumb)}></svelte:element>{/if}
              </svelte:element>
            {/if}
            {#if slider}
              <svelte:element this={slider.tag} use:bindPartAction={{ handle, name: "slider", revision: handle.revision }} {...partProps(slider)}>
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
        {#if panelContent}<svelte:element this={panelContent.tag} {...partProps(panelContent)}>{#if children}{@render children()}{/if}</svelte:element>{/if}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
