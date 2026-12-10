// Pure tri-state checks over a tree collection, in the compatibility vocabulary.

import type {
  TreeCheckStrategy,
  TreeCheckedState,
  TreeCollection,
} from "./compat/tree";

function isLeaf(tree: TreeCollection, key: string): boolean {
  return tree.children(key).length === 0;
}

function checkedLeaves(tree: TreeCollection, value: readonly string[]): Set<string> {
  const leaves = new Set<string>();
  for (const key of value) {
    if (!tree.has(key)) {
      continue;
    }
    if (isLeaf(tree, key)) {
      leaves.add(key);
    } else {
      for (const below of tree.descendants(key)) {
        if (isLeaf(tree, below)) {
          leaves.add(below);
        }
      }
    }
  }
  return leaves;
}

/** Every node's checkbox for a checked value, from one pass over the tree. */
export function treeCheckedStates(
  tree: TreeCollection,
  value: readonly string[],
  strategy: TreeCheckStrategy = "leaf",
): (key: string) => TreeCheckedState {
  const states = new Map<string, TreeCheckedState>();
  if (strategy === "independent") {
    for (const key of value) {
      states.set(key, true);
    }
    return (key: string) => states.get(key) ?? false;
  }
  const leaves = checkedLeaves(tree, value);
  const count = (key: string): readonly [number, number] => {
    if (isLeaf(tree, key)) {
      const checked = leaves.has(key);
      if (checked) {
        states.set(key, true);
      }
      return [1, checked ? 1 : 0];
    }
    let total = 0;
    let checked = 0;
    for (const child of tree.children(key)) {
      const [childTotal, childChecked] = count(child);
      total += childTotal;
      checked += childChecked;
    }
    if (checked > 0) {
      states.set(key, checked === total ? true : "indeterminate");
    }
    return [total, checked];
  };
  for (const root of tree.children(null)) {
    count(root);
  }
  return (key: string) => states.get(key) ?? false;
}

function report(
  tree: TreeCollection,
  leaves: ReadonlySet<string>,
  strategy: TreeCheckStrategy,
): string[] {
  const state = treeCheckedStates(tree, [...leaves], "leaf");
  const keys = tree.keys();
  if (strategy === "leaf") {
    return keys.filter((key) => leaves.has(key));
  }
  if (strategy === "branch") {
    return keys.filter((key) => state(key) === true);
  }
  return keys.filter((key) => {
    if (state(key) !== true) {
      return false;
    }
    const parent = tree.parent(key);
    return parent === null || state(parent) !== true;
  });
}

/** The checked value after a node's checkbox is pressed. */
export function toggleTreeChecked(
  tree: TreeCollection,
  value: readonly string[],
  key: string,
  {
    strategy = "leaf",
    checkable = () => true,
  }: {
    readonly strategy?: TreeCheckStrategy | undefined;
    readonly checkable?: ((key: string) => boolean) | undefined;
  } = {},
): readonly string[] {
  if (!checkable(key)) {
    return [...value];
  }
  if (strategy === "independent") {
    return value.includes(key)
      ? value.filter((checked) => checked !== key)
      : [...value, key];
  }
  const leaves = checkedLeaves(tree, value);
  const below = isLeaf(tree, key)
    ? [key]
    : tree.descendants(key).filter((node) => isLeaf(tree, node));
  const depth = tree.ancestors(key).length + 1;
  const affected = below.filter(
    (leaf) =>
      checkable(leaf) &&
      tree
        .ancestors(leaf)
        .slice(depth)
        .every((node) => checkable(node)),
  );
  const check = !affected.every((leaf) => leaves.has(leaf));
  for (const leaf of affected) {
    if (check) {
      leaves.add(leaf);
    } else {
      leaves.delete(leaf);
    }
  }
  return report(tree, leaves, strategy);
}
