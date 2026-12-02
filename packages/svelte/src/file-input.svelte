<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { PrimitiveFileInputDetails, PrimitiveFileInputOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** One row of the file list, as the `item` snippet receives it. */
  export interface FileInputRow {
    readonly file: File;
    readonly index: number;
  }

  /** Props for `FileInput`. `value` is bindable. */
  export interface FileInputProps
    extends PrimitiveProps<
      PrimitiveFileInputOptions,
      {
        /** Renders a row's name inside its file-name part; the file name when left out. */
        item?: Snippet<[FileInputRow]> | undefined;
        /** The picker button's text when one file is taken. */
        chooseFileLabel?: string | undefined;
        /** The picker button's text when several files are taken. */
        chooseFilesLabel?: string | undefined;
        /** The drop zone's content. */
        dropLabel?: string | Snippet | undefined;
        /** Each row's remove button content. */
        removeLabel?: string | Snippet | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `FileInput` on the headless path: the primitive
  // owns the file machine and the core bindings own the hidden input — its
  // `files` sync, the form reset and the picker's click. The adapter composes.
  // A change the host cancels through `details.cancel()` is not written back.
  import { fileInputPrimitive, formatFileSize } from "@bevelo/core";
  import type { PrimitiveFileInputApi } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  let {
    value = $bindable(),
    item,
    chooseFileLabel = "Choose file",
    chooseFilesLabel = "Choose files",
    dropLabel = "Drop files here",
    removeLabel = "Remove",
    ...rest
  }: FileInputProps = $props();

  const split = $derived(splitOptions(fileInputPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(fileInputPrimitive, () => {
    const report = split.options.onChange;
    return {
      ...split.options,
      value,
      onChange: (next: File[], details: PrimitiveFileInputDetails) => {
        report?.(next, details);
        if (!details.canceled) value = next;
      },
    };
  }, _uid);

  /** The primitive's api: open the picker, add, remove, clear and reset the list, and the drag steps. */
  export function api(): PrimitiveFileInputApi {
    return handle.api as unknown as PrimitiveFileInputApi;
  }

  const root = $derived(handle.part("root"));
  const state = $derived(handle.state as { files?: readonly File[] });
  const files = $derived(state.files ?? []);
  const native = $derived(handle.part("input-input"));
  const trigger = $derived(handle.part("input-trigger"));
  const zone = $derived(handle.part("input-dropzone"));
  const list = $derived(handle.part("input-list"));
  const pickerLabel = $derived(
    split.options.multiple === true || split.options.directory === true ? chooseFilesLabel : chooseFileLabel,
  );
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>
    {#if native}<svelte:element this={native.tag} use:bindPartAction={{ handle, name: "input-input", revision: handle.revision }} {...partProps(native)}></svelte:element>{/if}
    {#if trigger}<svelte:element this={trigger.tag} use:bindPartAction={{ handle, name: "input-trigger", revision: handle.revision }} {...partProps(trigger)}>{pickerLabel}</svelte:element>{/if}
    {#if zone}<svelte:element this={zone.tag} {...partProps(zone)}>{#if typeof dropLabel === "function"}{@render dropLabel()}{:else}{dropLabel}{/if}</svelte:element>{/if}
    {#if list}
      <svelte:element this={list.tag} {...partProps(list)}>
        {#each files as file, index (index + ":" + file.name)}
          {@const row = handle.part("input-item", { index })}
          {@const fileName = handle.part("file-name", { index })}
          {@const fileSize = handle.part("file-size", { index })}
          {@const remove = handle.part("input-item-remove", { index })}
          {#if row}
            <svelte:element this={row.tag} {...partProps(row)}>{#if fileName}<svelte:element this={fileName.tag} {...partProps(fileName)}>{#if item}{@render item({ file, index })}{:else}{file.name}{/if}</svelte:element>{/if}{#if fileSize}<svelte:element this={fileSize.tag} {...partProps(fileSize)}>{formatFileSize(file.size)}</svelte:element>{/if}{#if remove}<svelte:element this={remove.tag} {...partProps(remove)}>{#if typeof removeLabel === "function"}{@render removeLabel()}{:else}{removeLabel}{/if}</svelte:element>{/if}</svelte:element>
          {/if}
        {/each}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
