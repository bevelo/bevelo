// Shared internal helpers for Vue adapters and composition surfaces.
//
// `requireScope` / `requireInject` enforce injection boundaries, `present`,
// `contentOf`, `isBlank` and `slotOrProp` unify slot/description-list content
// handling, `hostAttrs` drops `ref` from root attrs, and `assignVueRef` writes
// callback or ref-object targets.
//
// Internal: not exported from any public subpath.

import { Comment, Fragment, Text, inject } from "vue";
import type { InjectionKey, VNode, VNodeChild } from "vue";
import type { Child } from "@bevelo/core";
import { descriptionNodes, isDescriptionList } from "./describe";

/** Reads a required injection or throws `<part> must be rendered inside <root>`. */
export function requireScope<T>(
  key: InjectionKey<T>,
  part: string,
  root: string,
  detail = ".",
): T {
  const scope = inject(key, null);
  if (scope === null) {
    throw new Error(`<${part}> must be rendered inside <${root}>${detail}`);
  }
  return scope;
}

/** Reads a required injection or throws a custom boundary error. */
export function requireInject<T>(key: InjectionKey<T>, message: string): T {
  const scope = inject(key, null);
  if (scope === null) {
    throw new Error(message);
  }
  return scope;
}

/** Whether a slot or prop value carries non-empty content. */
export function present(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  return value !== undefined && value !== null && value !== false && value !== "";
}

/** Renders a description list or passes Vue vnode children through as-is. */
export function contentOf(value: VNodeChild | readonly Child[] | undefined): VNodeChild {
  if (value === undefined) return undefined;
  return isDescriptionList(value)
    ? descriptionNodes(value as readonly Child[])
    : (value as VNodeChild);
}

/** Picks non-empty slot nodes when supplied, otherwise falls back to the prop. */
export function slotOrProp<T>(slot: (() => VNode[]) | undefined, prop: T): VNode[] | T {
  const slotted = slot?.();
  return slotted !== undefined && slotted.length > 0 ? slotted : prop;
}

/** Whether rendered slot content shows nothing: no nodes, or only comments and empty fragments. */
export function isBlank(content: readonly VNode[] | undefined): boolean {
  if (content === undefined) return true;
  return content.every((node) => {
    if (node.type === Comment) return true;
    if (node.type === Fragment) return isBlank(node.children as VNode[] | undefined);
    if (node.type === Text) return node.children === "";
    return false;
  });
}

type CompactProps<T> = {
  [Key in keyof T as undefined extends T[Key] ? never : Key]: T[Key];
} & {
  [Key in keyof T as undefined extends T[Key] ? Key : never]?: Exclude<T[Key], undefined>;
};

/** Drops keys whose value is `undefined`, preserving them as optional rather than present-but-undefined. */
export function compactProps<T extends Record<string, unknown>>(props: T): CompactProps<T> {
  const compacted: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) {
    if (value !== undefined) compacted[key] = value;
  }
  return compacted as CompactProps<T>;
}

/** Copies root attrs without `ref` so the caller's ref does not overwrite the part's binding ref. */
export function hostAttrs(
  attrs: Record<string, unknown>,
  extra?: Record<string, unknown>,
): Record<string, unknown> {
  const host: Record<string, unknown> = extra === undefined ? {} : { ...extra };
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "ref") continue;
    host[key] = value;
  }
  return host;
}

/** Assigns a template node to either a callback ref or a `{ value }` ref object. */
export function assignVueRef(targetRef: unknown, node: unknown): void {
  if (typeof targetRef === "function") {
    (targetRef as (target: unknown) => void)(node);
  } else if (targetRef !== null && typeof targetRef === "object" && "value" in targetRef) {
    (targetRef as { value: unknown }).value = node;
  }
}
