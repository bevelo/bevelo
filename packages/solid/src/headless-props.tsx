// The two helpers the migrated Solid content wrappers share.
//
// `hostProps` copies the host's element props while leaving out the names the
// wrapper owns (the primitive's options, `children`, `render`). It is called
// inside the accessor a part is given, so reading each value subscribes the
// part's props to that property: a host that writes `class={tone()}` sees the
// element update without the wrapper re-creating it.
//
// `descriptionNodes` renders a core `Child[]` (a description tree, the shape a
// data prop such as a card's `action` or a timeline item's `icon` declares) as
// Solid nodes, so the wrappers keep accepting the description form beside JSX.

//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.
export { descriptionNodes } from "./description-content";

/**
 * The host's element props, minus the names the wrapper owns.
 *
 * `children` is skipped before it is read: it is a getter that creates the
 * host's child components, and reading it while building the attribute map
 * would create them again.
 */
export function hostProps(
  props: Record<string, unknown>,
  owned: readonly string[],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(props)) {
    if (key === "children" || key === "render" || owned.includes(key)) {
      continue;
    }
    const value = props[key];
    if (value === undefined) {
      continue;
    }
    out[key] = value;
  }
  return out;
}
