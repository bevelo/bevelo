/**
 * @stable
 */
import { Fragment, createElement } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import type { Child } from "@ui-kit/core";
import {
  mentionMenuPrimitive,
  type MentionField,
  type MentionFilter,
  type MentionItem,
  type MentionMatch,
  type MentionSelection,
  type PrimitiveMentionMenuApi,
  type PrimitiveMentionMenuEntry,
} from "@ui-kit/core/primitives/mention-menu";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";

// The headless path for the mention menu.
//
// `mentionMenuPrimitive` owns the derivation (the match, the filter, the active
// row, the dismissal offset), the insertion and every attribute. This file owns
// the elements and the one thing the kernel cannot do without a node: the caret
// anchor. The split is the overlay batch's standing one (the kernel has no
// element, plan W1-11):
//
// - **The field is the truth.** Input, caret moves and focus all report the
//   field's live text and caret into the primitive (`typeText`/`syncCaret`), so a
//   space or a caret leaving the word closes the menu because the derivation
//   finds nothing. A controlled `text` is applied when it changes, never after a
//   keystroke: rewriting the field from a stale prop would move the caret to the
//   end, re-anchor the menu and lose the user's place.
// - **The anchor and the mirror.** A textarea has no caret element, so the panel
//   is positioned against a zero-size marker kept at the caret's viewport
//   position, and the caret's box comes from a hidden mirror of the field's text
//   (./caret-mirror). `positionElement` places the panel and follows the anchor;
//   a scroll or a resize re-measures rather than only re-positioning.
// - **The portal and the dismissal layer.** The panel renders under core's layer
//   root, where the view-based component's `portal: true` put it. `bindDismissals`
//   closes on an outside press unless the press was in the field, and a press in
//   the field is the field's own: the caret decides what happens next.
// - **The write-back.** `commitToken` says a choice replaced a range; the effect
//   writes the whole text and the caret in one commit, then focuses the field.
//   `focusToken` is the primitive's "focus the field" request, so the keyboard
//   never leaves the field while the menu is open.
//
// The parts surface (./mention-menu-parts) still composes the view-based
// component: the kernel has no default content (plan W1-14), and the generated
// projection renders the component's own rows, groups and panel contents, which a
// headless part cannot reproduce without inventing them. That is recorded as an
// open item rather than silently dropping the content.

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
  /** What starts a match: "@", "/", or several characters like "[[". An empty
   * trigger, or one containing whitespace, never matches. */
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
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the root's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<MentionPartState>, MentionPartState> | undefined;
  /** The root element. */
  ref?: Ref<HTMLElement> | undefined;
  /** Receives the component's api (`isOpen`, `text`, `focus`, ...) while mounted. */
  controller?: Controller<PrimitiveMentionMenuApi> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** One shared empty list: the kernel compares options by identity. */
const EMPTY_ITEMS: readonly MentionItem[] = [];

const noop = (): void => {};

interface RowProps {
  readonly handle: HeadlessHandle<Record<string, unknown>, unknown, unknown>;
  readonly index: number;
  readonly item: MentionItem;
}

/** One suggestion: the row and its icon, label and hint parts. */
function MentionRow(props: RowProps): ReactNode {
  const { handle, index, item } = props;
  const address = { index };
  const icon = usePart(
    handle,
    "icon",
    {
      children:
        item.icon === undefined ? undefined : descriptionNodes([item.icon as Child]),
    },
    undefined,
    address,
  );
  const label = usePart(handle, "label", { children: item.label }, undefined, address);
  const hint = usePart(
    handle,
    "hint",
    { children: item.description },
    undefined,
    address,
  );
  return usePart(
    handle,
    "item",
    { children: createElement(Fragment, null, icon, label, hint) },
    undefined,
    address,
  );
}

interface SectionProps {
  readonly handle: HeadlessHandle<Record<string, unknown>, unknown, unknown>;
  readonly index: number;
  readonly group: string | undefined;
  readonly rows: readonly ReactNode[];
}

/** One run of rows, its group wrapper and the rule before it. */
function MentionSection(props: SectionProps): ReactNode {
  const { handle, index, group, rows } = props;
  const address = { index };
  const separator = usePart(handle, "separator", {}, undefined, address);
  const groupLabel = usePart(
    handle,
    "group-label",
    { children: group },
    undefined,
    address,
  );
  const grouped = usePart(
    handle,
    "group",
    { children: createElement(Fragment, null, groupLabel, ...rows) },
    undefined,
    address,
  );
  if (group === undefined) {
    return createElement(Fragment, null, separator, ...rows);
  }
  return createElement(Fragment, null, separator, grouped);
}

/**
 * A text field where typing a trigger at a word boundary opens a suggestion list
 * anchored to the caret.
 */
export function MentionMenu(props: MentionMenuProps): ReactElement {
  const {
    text,
    defaultText = "",
    onTextChange,
    trigger = "@",
    items = EMPTY_ITEMS,
    onSelect,
    filter,
    insert,
    onOpenChange,
    disabled = false,
    label = "",
    placeholder = "",
    field = "textarea",
    status = "",
    id,
    className,
    style,
    render,
    ref,
    controller,
    ...element
  } = props;

  const handle = usePrimitive(mentionMenuPrimitive, {
    defaultText,
    trigger,
    items,
    disabled,
    label,
    placeholder,
    field,
    status,
    ...(text === undefined ? {} : { text }),
    ...(id === undefined ? {} : { id }),
    ...(onTextChange === undefined ? {} : { onTextChange }),
    ...(onSelect === undefined ? {} : { onSelect }),
    ...(filter === undefined ? {} : { filter }),
    ...(insert === undefined ? {} : { insert }),
    ...(onOpenChange === undefined ? {} : { onOpenChange }),
  });
  const api = handle.api;
  useControllerAttach(controller, api);
  const loose = handle as unknown as HeadlessHandle<Record<string, unknown>, unknown, unknown>;

  const fieldPart = usePart(
    loose,
    "input",
    // React reads `value` as a controlled field and warns without an
    // `onChange`; the no-op satisfies it while the primitive's own `input`
    // listener keeps doing the work.
    { onChange: noop },
    undefined,
    field === "input" ? "input" : "textarea",
  );

  const entries = api.entries() as readonly PrimitiveMentionMenuEntry[];
  const sections = api.sections();
  const listRows = sections.map((section, sectionIndex) => {
    const rows = section.options.map((option): ReactNode => {
      const entry = entries[option.index];
      if (entry === undefined) {
        return null;
      }
      return createElement(MentionRow, {
        key: "item:" + entry.item.id,
        handle: loose,
        index: option.index,
        item: entry.item,
      });
    });
    return createElement(MentionSection, {
      key: "section:" + sectionIndex,
      handle: loose,
      index: sectionIndex,
      group: section.group,
      rows,
    });
  });

  const statusPart = usePart(loose, "status", {
    children: status === "" ? undefined : status,
  });
  const emptyPart = usePart(loose, "empty", { children: "No matches" });
  const listPart = usePart(loose, "list", { children: listRows });
  const panelPart = usePart(
    loose,
    "panel",
    {
      children: createElement(Fragment, null, statusPart, emptyPart, listPart),
    },
    undefined,
    { portal: true },
  );

  return usePart<MentionPartState>(
    loose,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: createElement(Fragment, null, fieldPart, panelPart),
    },
    render as never,
  ) as ReactElement;
}

MentionMenu.displayName = "MentionMenu";

/** A controller for a `MentionMenu`: its api, once the field is mounted. */
export function createMentionMenuController(): Controller<PrimitiveMentionMenuApi> {
  return createController<PrimitiveMentionMenuApi>();
}

export { MentionMenuRoot, MentionMenuItem, MentionMenuIcon, MentionMenuLabel, MentionMenuHint, MentionMenuSeparator, MentionMenuGroup, MentionMenuGroupLabel, MentionMenuEmpty, MentionMenuStatus, MentionMenuPanel, MentionMenuList, MentionMenuInput } from "./mention-menu-parts";
export type { MentionMenuRootProps } from "./mention-menu-parts";
