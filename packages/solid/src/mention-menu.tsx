// The Solid adapter for the mention menu.
//
// `mentionMenuPrimitive` owns the derivation, the filter, the active row, the
// insertion and every attribute; Solid owns the elements and the caret anchor.
// The split is React's ../react/src/mention-menu.tsx, with Solid's idioms:
//
// - The component body runs once, so the props are read through an accessor and
//   every derived list is a memo that reads `handle.revision()` first.
// - The DOM half is one `createEffect` that reads the revision, the field signal
//   and the panel signal, then positions the portalled panel against the caret
//   anchor. A scroll or resize re-measures the anchor rather than only
//   re-positioning, for the reason the React file documents.
// - A choice writes the field value and the caret from `commitToken`, then
//   focuses the field from `focusToken`; a host's controlled `text` is applied
//   only when the prop changes.
//
// The parts surface (./mention-menu-parts) renders no default content: the kernel
// has no content slot.
//
// @stable — follows semver.

import { Index, Show, createEffect, createMemo, onCleanup } from "solid-js";
import type { Accessor, JSX } from "solid-js";
import type { Child } from "@bevelo/core";
import type { OptionSection } from "@bevelo/core/primitives/listbox";
import {
  mentionMenuPrimitive,
  type MentionField,
  type MentionFilter,
  type MentionItem,
  type MentionMatch,
  type MentionSelection,
  type PrimitiveMentionMenuApi,
  type PrimitiveMentionMenuEntry,
} from "@bevelo/core/primitives/mention-menu";
import { descriptionNodes, hostProps } from "./headless-props";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";

/** A controller for a `MentionMenu`: its api, once the field is mounted. */
export function createMentionMenuController(): Controller<PrimitiveMentionMenuApi> {
  return createController<PrimitiveMentionMenuApi>();
}

interface MentionMenuHandle {
  readonly api: PrimitiveMentionMenuApi;
  readonly element: HTMLElement | null;
}

/** The root part's state, as a render function sees it. */
interface MentionPartState {
  readonly open: boolean;
  readonly disabled: boolean;
  readonly text: string;
  readonly trigger: string;
  readonly match: MentionMatch | null;
}

export type MentionMenuProps = {
  /** The host's text. A present value makes the field controlled. */
  text?: string | undefined;
  /** The text before a host controls it. */
  defaultText?: string | undefined;
  /** Reports the field's text after every change, its own insertion included. */
  onTextChange?: ((text: string) => void) | undefined;
  /** What starts a match. */
  trigger?: string | undefined;
  /** The suggestions, in the order the host wants them. */
  items?: readonly MentionItem[] | undefined;
  /** Reports a chosen item, the text after the insertion and the range it
   * replaced. */
  onSelect?: ((selection: MentionSelection) => void) | undefined;
  /** Decides which items the typed query keeps. */
  filter?: MentionFilter | undefined;
  /** What replaces the trigger and query. */
  insert?: ((item: MentionItem, match: MentionMatch) => string) | undefined;
  /** Reports whether the panel is open. */
  onOpenChange?: ((open: boolean) => void) | undefined;
  /** Disables typing, opening and selection. */
  disabled?: boolean | undefined;
  /** The field's accessible name, and the panel's. */
  label?: string | undefined;
  /** Placeholder text for the field. */
  placeholder?: string | undefined;
  /** The control the host types into. */
  field?: MentionField | undefined;
  /** Text for a polite live region inside the panel. */
  status?: string | undefined;
  /** Id prefix for the field, the listbox and the option ids. */
  id?: string | undefined;
  class?: string | undefined;
  /** The React spelling, accepted for hosts porting a wrapper. */
  className?: string | undefined;
  style?: JSX.CSSProperties | string | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: ((props: Record<string, unknown>, state: MentionPartState) => JSX.Element) | undefined;
  /** Solid's ref channel: the primitive's api plus the root element. */
  ref?: ((handle: MentionMenuHandle | null) => void) | undefined;
  /** Receives the primitive's api (`isOpen`, `text`, `focus`, ...) while mounted. */
  controller?: Controller<PrimitiveMentionMenuApi> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** The names the wrapper owns: everything else is an element prop. */
const OWNED = [
  "text",
  "defaultText",
  "onTextChange",
  "trigger",
  "items",
  "onSelect",
  "filter",
  "insert",
  "onOpenChange",
  "disabled",
  "label",
  "placeholder",
  "field",
  "status",
  "id",
  "class",
  "className",
  "style",
  "render",
  "ref",
  "controller",
] as const;

/** One shared empty list: the kernel compares options by identity. */
const EMPTY_ITEMS: readonly MentionItem[] = [];

interface RowProps {
  readonly handle: HeadlessHandle<Record<string, unknown>, unknown, unknown>;
  readonly index: number;
  readonly item: Accessor<MentionItem | undefined>;
}

/** One suggestion: the row and its icon, label and hint parts. */
function MentionRow(props: RowProps): JSX.Element {
  const address = { index: props.index };
  const icon = usePart(
    props.handle,
    "icon",
    () => ({
      children:
        props.item()?.icon === undefined
          ? undefined
          : descriptionNodes([props.item()?.icon as Child]),
    }),
    undefined,
    address,
  );
  const label = usePart(
    props.handle,
    "label",
    () => ({ children: props.item()?.label }),
    undefined,
    address,
  );
  const hint = usePart(
    props.handle,
    "hint",
    () => ({ children: props.item()?.description }),
    undefined,
    address,
  );
  return usePart(
    props.handle,
    "item",
    () => ({ children: [icon, label, hint] }),
    undefined,
    address,
  );
}

interface SectionProps {
  readonly handle: HeadlessHandle<Record<string, unknown>, unknown, unknown>;
  readonly index: number;
  readonly section: Accessor<OptionSection>;
  readonly entries: Accessor<readonly PrimitiveMentionMenuEntry[]>;
}

/** One run of rows, its group wrapper and the rule before it. */
function MentionSection(props: SectionProps): JSX.Element {
  const address = { index: props.index };
  const separator = usePart(props.handle, "separator", {}, undefined, address);
  const groupLabel = usePart(
    props.handle,
    "group-label",
    () => ({ children: props.section().group }),
    undefined,
    address,
  );
  const rows = (): JSX.Element => (
    <Index each={props.section().options}>
      {(option) => (
        <MentionRow
          handle={props.handle}
          index={option().index}
          item={() => props.entries()[option().index]?.item}
        />
      )}
    </Index>
  );
  const grouped = usePart(
    props.handle,
    "group",
    () => ({ children: [groupLabel, rows()] }),
    undefined,
    address,
  );
  return (
    <>
      {separator}
      <Show when={props.section().group === undefined} fallback={grouped}>
        {rows()}
      </Show>
    </>
  );
}

/**
 * A text field where typing a trigger at a word boundary opens a suggestion list
 * anchored to the caret.
 */
export function MentionMenu(props: MentionMenuProps): JSX.Element {
  const handle = usePrimitive(mentionMenuPrimitive, () => ({
    defaultText: props.defaultText ?? "",
    trigger: props.trigger ?? "@",
    items: props.items ?? EMPTY_ITEMS,
    disabled: props.disabled === true,
    label: props.label ?? "",
    placeholder: props.placeholder ?? "",
    field: props.field ?? "textarea",
    status: props.status ?? "",
    ...(props.text === undefined ? {} : { text: props.text }),
    ...(props.id === undefined ? {} : { id: props.id }),
    ...(props.onTextChange === undefined ? {} : { onTextChange: props.onTextChange }),
    ...(props.onSelect === undefined ? {} : { onSelect: props.onSelect }),
    ...(props.filter === undefined ? {} : { filter: props.filter }),
    ...(props.insert === undefined ? {} : { insert: props.insert }),
    ...(props.onOpenChange === undefined ? {} : { onOpenChange: props.onOpenChange }),
  }));
  const api = handle.api;
  useControllerAttach(props.controller, api);

  let rootNode: HTMLElement | undefined;

  // The handle the host's ref receives.
  createEffect(() => {
    const element = rootNode;
    const callback = props.ref;
    if (element === undefined || callback === undefined) {
      return;
    }
    callback({ api, element });
    onCleanup(() => callback(null));
  });

  const entries = createMemo<readonly PrimitiveMentionMenuEntry[]>(() => {
    handle.revision();
    return api.entries();
  });
  const sections = createMemo<OptionSection[]>(() => {
    handle.revision();
    return api.sections();
  });

  const listChildren = (): JSX.Element => (
    <Index each={sections()}>
      {(section, sectionIndex) => (
        <MentionSection
          handle={handle as unknown as HeadlessHandle<Record<string, unknown>, unknown, unknown>}
          index={sectionIndex}
          section={section}
          entries={entries}
        />
      )}
    </Index>
  );

  const status = usePart(handle, "status", () => ({
    children: (props.status ?? "") === "" ? undefined : props.status,
  }));
  const empty = usePart(handle, "empty", { children: "No matches" });
  const list = usePart(handle, "list", () => ({ children: listChildren() }));
  const panel = usePart(
    handle,
    "panel",
    () => ({
      children: [status, empty, list],
    }),
    undefined,
    { portal: true },
  );
  const field = usePart(
    handle,
    "input",
    () => ({}),
    undefined,
    {
      get tag() {
        return (props.field ?? "textarea") === "input" ? "input" : "textarea";
      },
    },
  );

  return usePart<MentionPartState>(
    handle,
    "root",
    () => ({
      ...hostProps(props as unknown as Record<string, unknown>, OWNED),
      class: props.class,
      className: props.className,
      style: props.style,
      ref: (node: Element | null) => {
        rootNode = node instanceof HTMLElement ? node : undefined;
      },
      children: [field, panel],
    }),
    props.render,
  ) as JSX.Element;
}
