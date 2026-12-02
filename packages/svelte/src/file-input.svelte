<script lang="ts">
  // The Svelte adapter for `FileInput` on the headless path: the primitive
  // owns the file machine and the core bindings own the hidden input — its
  // `files` sync, the form reset and the picker's click. The adapter composes.
  import { fileInputPrimitive, formatFileSize } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps } from "./headless.svelte.js";

  let {
    accept = "", multiple = undefined, directory = undefined, disabled = undefined,
    label = "File upload", maxSize = 0, minSize = 0, maxFiles = 0,
    dropzone = undefined, value = undefined, defaultValue = undefined,
    validate = undefined, name = undefined, form = undefined, required = undefined,
    capture = undefined,
    onchange = undefined, onvaluechange = undefined, onfileschange = undefined, onreject = undefined,
    onChange = undefined, onValueChange = undefined, onFilesChange = undefined, onReject = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(fileInputPrimitive, () => ({
    accept, multiple, directory, disabled, label, maxSize, minSize, maxFiles,
    dropzone, value, defaultValue, validate, name, form, required, capture,
    onChange: onChange ?? onchange,
    onValueChange: onValueChange ?? onvaluechange,
    onFilesChange: onFilesChange ?? onfileschange,
    onReject: onReject ?? onreject,
  } as never), _uid);

  const root = $derived(handle.part("root"));
  const state = $derived(handle.state as { files?: readonly File[] });
  const files = $derived(state.files ?? []);
  const native = $derived(handle.part("input-input"));
  const trigger = $derived(handle.part("input-trigger"));
  const zone = $derived(handle.part("input-dropzone"));
  const list = $derived(handle.part("input-list"));
  const pickerLabel = $derived(multiple === true || directory === true ? "Choose files" : "Choose file");
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>
    {#if native}<svelte:element this={native.tag} use:bindPartAction={{ handle: handle as never, name: "input-input", revision: handle.revision }} {...partProps(native)}></svelte:element>{/if}
    {#if trigger}<svelte:element this={trigger.tag} use:bindPartAction={{ handle: handle as never, name: "input-trigger", revision: handle.revision }} {...partProps(trigger)}>{pickerLabel}</svelte:element>{/if}
    {#if zone}<svelte:element this={zone.tag} {...partProps(zone)}>Drop files here</svelte:element>{/if}
    {#if list}
      <svelte:element this={list.tag} {...partProps(list)}>
        {#each files as file, index (index + ":" + file.name)}
          {@const item = handle.part("input-item", { index })}
          {@const fileName = handle.part("file-name", { index })}
          {@const fileSize = handle.part("file-size", { index })}
          {@const remove = handle.part("input-item-remove", { index })}
          {#if item}
            <svelte:element this={item.tag} {...partProps(item)}>{#if fileName}<svelte:element this={fileName.tag} {...partProps(fileName)}>{file.name}</svelte:element>{/if}{#if fileSize}<svelte:element this={fileSize.tag} {...partProps(fileSize)}>{formatFileSize(file.size)}</svelte:element>{/if}{#if remove}<svelte:element this={remove.tag} {...partProps(remove)}>Remove</svelte:element>{/if}</svelte:element>
          {/if}
        {/each}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
