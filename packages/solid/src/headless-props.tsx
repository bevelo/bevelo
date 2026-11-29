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
import { For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import type { JSX } from "solid-js";
import type { Child, Description } from "@ui-kit/core";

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

function isDescription(value: Child): value is Description {
  return typeof value === "object" && value !== null && "tag" in value;
}

function descriptionView(description: Description): JSX.Element {
  return (
    <Dynamic component={description.tag} {...(description.attrs ?? {})}>
      <Show when={(description.children ?? []).length > 0}>
        {descriptionNodes(description.children)}
      </Show>
    </Dynamic>
  );
}

/**
 * A description tree as Solid nodes.
 *
 * A description's attributes are already DOM names, which is what Solid writes,
 * so the tree can be rendered without a translation table. Strings and numbers
 * are text; an unknown child renders nothing rather than a bogus element.
 */
export function descriptionNodes(children: readonly Child[] | undefined): JSX.Element {
  return (
    <For each={children ?? []}>
      {(child: Child) => {
        if (child === null || child === undefined || child === false) {
          return null;
        }
        if (typeof child === "string" || typeof child === "number") {
          return child;
        }
        if (isDescription(child)) {
          return descriptionView(child);
        }
        return null;
      }}
    </For>
  );
}
