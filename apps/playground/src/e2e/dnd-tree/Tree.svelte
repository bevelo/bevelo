<script lang="ts">
  import { treeZones } from "@bevelo/dnd/dom";
  import { outline } from "@bevelo/dnd/tree";
  import { useDnd, useDropZone } from "../../../../../packages/svelte/src/dnd.svelte.ts";
  import { applyTree, depthOf, label, TREE, TREE_INDENT, treeText, type TreeNode } from "../shared";
  import Row from "./Row.svelte";

  const plugins = [treeZones(outline)] as const;
  let nodes = $state.raw<readonly TreeNode[]>(TREE);
  const dnd = useDnd(() => ({ plugins, label, onDrop: (result) => (nodes = applyTree(nodes, result)) }));
  const zone = useDropZone(dnd, () => {
    const current = nodes;
    return { id: "tree", items: current.map((node) => node.id), tree: { indent: TREE_INDENT, depthOf: (id: string) => depthOf(current, id) } };
  });
</script>

<ul {@attach zone.attach} data-zone="tree" class="e2e-zone">
  {#each nodes as node (node.id)}
    <Row {dnd} id={node.id} depth={depthOf(nodes, node.id)} />
  {/each}
</ul>
<output data-state-text="">{treeText(nodes)}</output>
