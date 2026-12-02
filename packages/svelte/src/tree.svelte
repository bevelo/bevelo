<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { PrimitiveTreeApi, PrimitiveTreeOptions, TreeSelectionMode } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** One visible row, as the `item` and `indicator` snippets receive it. */
  export interface TreeRowState {
    readonly id: string;
    readonly label: string;
    readonly level: number;
    readonly hasChildren: boolean;
    readonly expanded: boolean;
    readonly disabled: boolean;
    readonly selected: boolean;
    readonly tabStop: boolean;
    readonly checked: boolean;
    /** `loadChildren` is running for this branch. */
    readonly loading: boolean;
    /** The last `loadChildren` for this branch rejected. */
    readonly failed: boolean;
  }

  /** What `onAction` reports beside the row's id. */
  export interface TreeActionDetails {
    readonly event?: Event | undefined;
  }

  /** The tree's api: the primitive's, plus whole-tree expansion, selection and reveal. */
  export type TreeApi = PrimitiveTreeApi & {
    expandAll(): void;
    collapseAll(): void;
    setValue(value: string | readonly string[] | null): void;
    reveal(id: string): void;
  };

  /** Props for `Tree`. `expanded`, `selected` and `checked` are bindable. */
  export interface TreeProps
    extends Omit<
      PrimitiveProps<
        PrimitiveTreeOptions,
        {
          /** Renders a row's content inside its label part; the label text when left out. */
          item?: Snippet<[TreeRowState]> | undefined;
          /** The branch indicator's content. */
          indicator?: string | Snippet<[TreeRowState]> | undefined;
        },
        HTMLUListElement
      >,
      "selected"
    > {
    /** Slash-separated paths turned into the tree when `items` is left out. */
    paths?: readonly string[] | undefined;
    /** The selection: an id, or a list in `mode="multiple"`. */
    selected?: string | readonly string[] | undefined;
    /** The selection while `selected` is not bound or given. */
    defaultValue?: string | readonly string[] | undefined;
    /** How a row press changes the selection. */
    mode?: TreeSelectionMode | undefined;
    /** Loads a branch's children each time it opens; a rejection marks it failed. */
    loadChildren?: ((id: string, details: { readonly signal: AbortSignal }) => Promise<void> | void) | undefined;
    /** Reports a row's action: every press in `single` and `none` modes. */
    onAction?: ((id: string, details: TreeActionDetails) => void) | undefined;
    /** Renders a checkbox in every row. */
    checkboxes?: boolean | undefined;
    /** The checked ids. */
    checked?: readonly string[] | undefined;
    /** The checked ids while `checked` is not bound or given. */
    defaultChecked?: readonly string[] | undefined;
    /** Reports the checked ids after a checkbox toggles. */
    onCheckedChange?: ((ids: string[]) => void) | undefined;
  }
</script>

<script lang="ts">
  // The Svelte adapter for `Tree` on the headless path: the primitive owns the
  // visible run, the cursor and the keyboard contract; Svelte owns the rows,
  // the expanded, selected and checked lists the host leaves unbound, and the
  // async child loads. Focus follows the machine: a prevented default on
  // keydown is the primitive saying the cursor moved, and the DOM probe puts
  // the ring on the row it names.
  //
  // The adapter always hands the primitive an `expanded` list, its own copy
  // while the host does not give one, so `api().expandAll()` and `reveal`
  // can rewrite expansion without replaying presses.
  import { onDestroy } from "svelte";
  import {
    toggleTreeId,
    treeAncestorIds,
    treeBranchIds,
    treeFromPaths,
    treeOpenedIds,
    treePrimitive,
    treeSelectionIds,
    treeSelectStep,
  } from "@bevelo/core";
  import { initialTreeExpanded } from "@bevelo/core/primitives/tree";
  import { usePrimitive, partProps, bindPartAction, splitOptions } from "./headless.svelte.js";

  let {
    expanded = $bindable(),
    selected = $bindable(),
    checked = $bindable(),
    item,
    indicator = "▸",
    paths,
    defaultValue,
    mode = "single",
    loadChildren,
    onAction,
    checkboxes = false,
    defaultChecked,
    onCheckedChange,
    ...rest
  }: TreeProps = $props();

  const split = $derived(splitOptions(treePrimitive, rest));
  const items = $derived(split.options.items ?? (paths === undefined ? [] : treeFromPaths(paths)));
  const _uid = $props.id();

  // Each list is its bindable prop once written; the default answers until then.
  // svelte-ignore state_referenced_locally
  const seedExpanded = initialTreeExpanded(items, rest.defaultExpanded ?? []);
  let loading = $state<readonly string[]>([]);
  let failed = $state<readonly string[]>([]);

  const currentExpanded = $derived(expanded ?? seedExpanded);
  const currentSelected = $derived(treeSelectionIds(selected === undefined ? defaultValue : selected));
  const currentChecked = $derived(checked ?? defaultChecked ?? []);

  const loads = new Set<AbortController>();
  onDestroy(() => {
    for (const controller of loads) controller.abort();
  });

  function load(id: string): void {
    const loader = loadChildren;
    if (loader === undefined) return;
    if (!loading.includes(id)) loading = [...loading, id];
    failed = failed.filter((entry) => entry !== id);
    const controller = new AbortController();
    loads.add(controller);
    const settle = (ok: boolean): void => {
      loads.delete(controller);
      loading = loading.filter((entry) => entry !== id);
      if (!ok && !failed.includes(id)) failed = [...failed, id];
    };
    new Promise<void>((resolve) => resolve(loader(id, { signal: controller.signal }))).then(
      () => settle(true),
      () => settle(false),
    );
  }

  function commitExpanded(next: string[], loadOpened: boolean): void {
    const previous = currentExpanded;
    expanded = next;
    split.options.onChange?.(next);
    if (loadOpened) for (const id of treeOpenedIds(previous, next)) load(id);
  }

  function commitSelected(next: readonly string[]): void {
    selected = mode === "multiple" || next.length !== 1 ? next : next[0];
  }

  function press(id: string): void {
    const step = treeSelectStep(mode, currentSelected, id);
    if (step.selected !== undefined) commitSelected(step.selected);
    if (step.select) split.options.onSelect?.(id);
    if (step.action) onAction?.(id, { event: undefined });
  }

  function toggleChecked(id: string): void {
    const next = toggleTreeId(currentChecked, id);
    checked = next;
    onCheckedChange?.(next);
  }

  const handle = usePrimitive(treePrimitive, () => ({
    ...split.options,
    items,
    expanded: currentExpanded,
    selected: currentSelected[0],
    onChange: (next: string[]) => commitExpanded(next, true),
    onSelect: press,
  }), _uid);

  /** The tree's api: the primitive's, plus whole-tree expansion, selection and reveal. */
  export function api(): TreeApi {
    return {
      ...(handle.api as PrimitiveTreeApi),
      expandAll: () => commitExpanded(treeBranchIds(items), false),
      collapseAll: () => commitExpanded([], false),
      setValue: (next) => {
        commitSelected(treeSelectionIds(next));
        if (typeof next === "string") split.options.onSelect?.(next);
      },
      reveal: (id) => {
        const ancestors = treeAncestorIds(items, id);
        if (ancestors.length > 0) commitExpanded([...new Set([...currentExpanded, ...ancestors])], false);
        handle.api.focus(id);
      },
    };
  }

  const root = $derived(handle.part("root"));
  const rowIds = $derived.by(() => {
    handle.revision;
    return handle.api.visibleIds();
  });
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>
    {#each rowIds as id, index (id)}
      {@const address = { index }}
      {@const rowPart = handle.part("row", address)}
      {@const indicatorPart = handle.part("indicator", address)}
      {@const labelPart = handle.part("label", address)}
      {#if rowPart}
        {@const isSelected = currentSelected.includes(id)}
        {@const isLoading = loading.includes(id)}
        {@const isFailed = failed.includes(id)}
        {@const isChecked = currentChecked.includes(id)}
        {@const row = { ...(rowPart.state as unknown as TreeRowState), selected: isSelected, checked: isChecked, loading: isLoading, failed: isFailed }}
        <svelte:element this={rowPart.tag} {...partProps(rowPart, { "aria-selected": isSelected ? "true" : "false", "data-selected": isSelected ? "" : undefined, "aria-busy": isLoading ? "true" : undefined })}>{#if indicatorPart}<svelte:element this={indicatorPart.tag} {...partProps(indicatorPart, { "data-loading": isLoading ? "" : undefined, "data-failed": isFailed ? "" : undefined })}>{#if typeof indicator === "function"}{@render indicator(row)}{:else}{indicator}{/if}</svelte:element>{/if}{#if checkboxes}<input type="checkbox" data-slot="tree-checkbox" data-part="checkbox" data-checked={isChecked ? "" : undefined} data-disabled={row.disabled ? "" : undefined} disabled={row.disabled} checked={isChecked} style="appearance: none; margin: 0" onclick={(event) => event.stopPropagation()} onchange={() => { if (!row.disabled) toggleChecked(id); }} />{/if}{#if labelPart}<svelte:element this={labelPart.tag} {...partProps(labelPart)}>{#if item}{@render item(row)}{:else}{row.label}{/if}</svelte:element>{/if}</svelte:element>
      {/if}
    {/each}
  </svelte:element>
{/if}
