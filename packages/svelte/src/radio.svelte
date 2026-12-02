<script lang="ts">
  // The Svelte adapter for `Radio` on the headless path: the primitive owns the
  // selection machine and the roving tab stop; Svelte owns the rows and the
  // per-item carriers. Focus follows clicks and keys through the DOM probe —
  // the machine moves the tab stop, the probe puts the focus ring on it.
  import { radioPrimitive } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps } from "./headless.svelte.js";
  import Describe from "./describe.svelte";
  import HiddenInput from "./hidden-input.svelte";

  let {
    value = undefined, defaultValue = undefined, disabled = undefined,
    readOnly = undefined, invalid = undefined, orientation = undefined,
    loop = undefined, label = undefined, indicator = undefined, items = [],
    name = undefined, onchange = undefined, onvaluechange = undefined,
    onChange = undefined, onValueChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(radioPrimitive, () => ({
    value, defaultValue, disabled, readOnly, invalid, orientation, loop, label,
    indicator: Array.isArray(indicator) && indicator.length > 0,
    items, name,
    onChange: onChange ?? onchange,
    onValueChange: onValueChange ?? onvaluechange,
  } as never), _uid);

  const root = $derived(handle.part("root"));
  const rows = $derived(items as readonly {
    value: string;
    label: string;
    disabled?: boolean;
    description?: string;
    icon?: readonly Child[];
  }[]);
  const indicatorContent = $derived(
    Array.isArray(indicator) && indicator.length > 0 ? (indicator as readonly Child[]) : undefined,
  );
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, rest)}>
    {#each rows as item, index (item.value)}
      {@const address = { index }}
      {@const labelPart = handle.part("label", address)}
      {@const control = handle.part("radio", address)}
      {@const mark = handle.part("indicator", address)}
      {@const iconPart = handle.part("icon", address)}
      {@const text = handle.part("label-text", address)}
      {@const descriptionPart = handle.part("description", address)}
      {@const input = handle.part("input", address)}
      {#if labelPart}<svelte:element this={labelPart.tag} {...partProps(labelPart)}>{#if control}<svelte:element this={control.tag} {...partProps(control)}>{#if mark}<svelte:element this={mark.tag} {...partProps(mark)}>{#if indicatorContent}{#each indicatorContent as child}<Describe node={child} />{/each}{/if}</svelte:element>{/if}</svelte:element>{/if}{#if iconPart && item.icon !== undefined && item.icon.length > 0}<svelte:element this={iconPart.tag} {...partProps(iconPart)}>{#each item.icon as child}<Describe node={child} />{/each}</svelte:element>{/if}{#if text}<svelte:element this={text.tag} {...partProps(text)}>{item.label}</svelte:element>{/if}{#if descriptionPart && (item.description ?? "") !== ""}<svelte:element this={descriptionPart.tag} {...partProps(descriptionPart)}>{item.description}</svelte:element>{/if}</svelte:element>{/if}
      <HiddenInput part={input as never} handle={handle as never} address={address} />
    {/each}
  </svelte:element>
{/if}
