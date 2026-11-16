// A mention menu: a text field where typing "@" or "/" at a word boundary opens
// a suggestion list anchored to the caret.
//
// Decisions worth naming:
//
// - The match is derived from the field, never remembered as the truth. Every
//   input, caret move and focus re-reads the text before the caret, so the menu
//   cannot stay open over a word that is no longer there: a space or the caret
//   leaving the word closes it because the derivation finds nothing, not because
//   some listener remembered to close.
// - The panel is anchored to a zero-size marker kept at the caret's viewport
//   position, and positioned by the engine against it. A textarea has no caret
//   element, so the alternatives were duplicating the engine's flip and clamp
//   maths or inventing a second positioning policy; a mirror (an off-screen copy
//   of the field's text, measured) is how the caret's box is found at all.
// - Focus never leaves the field: the highlighted suggestion is published with
//   aria-activedescendant, and a press on the panel is prevented from moving
//   focus, so the click that follows cannot be preceded by a blur that closes it.
// - A controlled text prop is applied when it changes, not after every keystroke.
//   input and textarea snap a rejected value back inside the input event; a
//   caret-anchored menu cannot pay that, because rewriting the field from a stale
//   prop moves the caret to the end, which both re-anchors the menu and loses the
//   user's place. A host that rejects a change sets the prop back and the field
//   follows on that commit.
// - Escape dismisses this occurrence, tracked by the trigger's own offset and
//   shifted by later edits, so typing on after Escape does not reopen it while
//   deleting the trigger does.
// - Group headings, the rule between two groups and the empty line are this
//   component's own parts, painted under the reference's data-slot names. The
//   reference's separator is host markup with no data equivalent, so the rule
//   marks the boundary between two groups - which is where its own example puts
//   one. No enter/exit animation is rendered: the panel is absent while closed,
//   so data-starting-style/data-ending-style have nothing to describe.
// - Measurement is one path only. Chromium's live value ranges would measure the
//   caret without a mirror, but a fast path only one engine runs is code no test
//   in this repository can execute; the mirror is what every environment gets.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import { positionElement } from "../engines/positioning";
import type { PositionBinding } from "../engines/positioning";
import { instanceIdFor, lazyInstanceId } from "../id";
import { bindDismissals, layerRoot } from "../platform";
import type { DismissReason } from "../platform";
import type { Child, Description } from "../render";
import {
  firstEnabled,
  groupOptionSections,
  indexOptions,
  lastEnabled,
  moveEnabled,
  optionDomId,
  resolveActive,
} from "./listbox";
import type { IndexedOption, ListboxOption } from "./listbox";

/** One suggestion. */
export interface MentionItem {
  /** Identity, and what onSelect reports the item by. Unique within the list. */
  readonly id: string;
  /** Visible text, and what the default insertion writes after the trigger. */
  readonly label: string;
  /** Secondary text shown after the label, like the handle a mention inserts. */
  readonly description?: string;
  /** Content rendered before the label and hidden from assistive technology. */
  readonly icon?: Child;
  /** More words the default filter matches, like ["team"] for "Pro plan". */
  readonly keywords?: readonly string[];
  /** A disabled row is visible and announced but cannot be chosen. */
  readonly disabled?: boolean;
  /** Consecutive rows with the same group are one announced group under one
   * heading, and two groups are separated by a rule. */
  readonly group?: string;
}

/** The span of text a match covers, in the field's text. */
export interface MentionRange {
  readonly start: number;
  readonly end: number;
}

/** A trigger and the text between it and the caret. */
export interface MentionMatch extends MentionRange {
  /** The trigger's own text, like "@". */
  readonly trigger: string;
  /** What was typed between the trigger and the caret. */
  readonly query: string;
}

/** A text with the match replaced, the range it replaced and where the caret
 * belongs afterwards. */
export interface MentionEdit {
  /** The field's text after the insertion. */
  readonly text: string;
  /** The range of the text before the insertion that was replaced. */
  readonly range: MentionRange;
  /** Where the caret sits in the text after the insertion. */
  readonly caret: number;
}

/** What onSelect receives. */
export interface MentionSelection {
  readonly item: MentionItem;
  /** The field's text after the insertion. */
  readonly text: string;
  /** The range of the text before the insertion that was replaced. */
  readonly range: MentionRange;
  /** Where the caret belongs in the text. A controlled host needs it to put the
   * caret after the insertion instead of at the end of the field. */
  readonly caret: number;
}

/** Decides whether an item matches the typed query. */
export type MentionFilter = (item: MentionItem, query: string) => boolean;

/** The controls a mention menu can put its field around. */
export const MENTION_FIELDS = ["textarea", "input"] as const;

export type MentionField = (typeof MENTION_FIELDS)[number];

/** Characters a word trigger may follow: a phrase that opens, so a mention typed
 * inside a quote or a bracket still starts one. */
const OPENERS = "([{\"'";

/** How far below the caret's line the panel starts, in pixels. */
const CARET_OFFSET = 4;

const CARET_MARKER = "\u200b";

/** The field properties the mirror has to reproduce to lay text out the same
 * way. Layout-affecting ones only: a copy that reproduced paint would still
 * measure the same boxes. */
const MIRROR_STYLES = [
  "direction",
  "box-sizing",
  "border-top-width",
  "border-right-width",
  "border-bottom-width",
  "border-left-width",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "font-style",
  "font-variant",
  "font-weight",
  "font-stretch",
  "font-size",
  "line-height",
  "font-family",
  "font-feature-settings",
  "text-align",
  "text-transform",
  "text-indent",
  "letter-spacing",
  "word-spacing",
  "tab-size",
  "word-break",
  "overflow-wrap",
] as const;

/**
 * The trigger match that ends at the caret, if there is one.
 *
 * A trigger only matches at the start of a word: typed mid-word ("hi@there") it
 * is text, and a space or a newline before the caret ends the match with no
 * query. Scanning back stops at the first character a query cannot contain, so
 * the work is bounded by the word under the caret.
 */
export function findMentionMatch(
  text: string,
  caret: number,
  trigger: string,
): MentionMatch | null {
  // A trigger that is whitespace cannot be told apart from the text around it.
  if (trigger === "" || /\s/u.test(trigger)) {
    return null;
  }
  const end = Math.min(Math.max(caret, 0), text.length);
  // The word the caret is in: a query never crosses whitespace, so the match has
  // to start inside it.
  let wordStart = end;
  while (wordStart > 0 && !/\s/u.test(text[wordStart - 1] ?? "")) {
    wordStart -= 1;
  }
  // From the caret backwards, so the nearest trigger wins: "@a@b" with the caret
  // at the end is the second mention, not a query that contains the trigger.
  for (let start = end - trigger.length; start >= wordStart; start -= 1) {
    if (!text.startsWith(trigger, start)) {
      continue;
    }
    // A trigger is at a word boundary: the text begins, whitespace precedes it,
    // or an opening bracket or quote does.
    if (start > 0) {
      const before = text[start - 1] ?? "";
      if (!/\s/u.test(before) && !OPENERS.includes(before)) {
        continue;
      }
    }
    return { trigger, start, end, query: text.slice(start + trigger.length, end) };
  }
  return null;
}

/**
 * Replaces a match with an insertion, as the numbers onSelect reports.
 *
 * "range" is the replaced range in the text before the insertion and "caret" is
 * where the caret belongs in the returned text, so a controlled host can write
 * both back without recomputing them.
 */
export function replaceMention(
  text: string,
  match: MentionMatch,
  insertion: string,
): MentionEdit {
  const start = Math.min(Math.max(match.start, 0), text.length);
  const end = Math.min(Math.max(match.end, start), text.length);
  return {
    text: text.slice(0, start) + insertion + text.slice(end),
    range: { start, end },
    caret: start + insertion.length,
  };
}

/** The default replacement: the trigger, the label and a space, so the user can
 * keep typing the sentence around the mention. */
export function defaultMentionInsert(item: MentionItem, match: MentionMatch): string {
  return match.trigger + item.label + " ";
}

/** The default filter: a case-insensitive substring of the label or any keyword.
 * An empty query matches everything, which is what a menu with nothing typed
 * after the trigger shows. */
export function defaultMentionFilter(item: MentionItem, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (needle === "") {
    return true;
  }
  return [item.label, ...(item.keywords ?? [])].some((text) =>
    text.toLowerCase().includes(needle),
  );
}

/** One visible suggestion and its position in the host's array. The position is
 * what keeps an option's DOM id stable while a query filters the rows. */
interface MentionEntry {
  readonly item: MentionItem;
  readonly index: number;
}

/** The box of the caret at an offset, in viewport coordinates. */
interface CaretBox {
  readonly x: number;
  readonly y: number;
  readonly height: number;
}

/**
 * The range an edit replaced, from the text before and after it.
 *
 * The common prefix and suffix are the edit's frame; what is left between them
 * is the range that was replaced. It is how a dismissed match is moved along
 * without the component watching for edits it did not cause.
 */
function editRange(before: string, after: string): MentionRange {
  const shortest = Math.min(before.length, after.length);
  let start = 0;
  while (start < shortest && before[start] === after[start]) {
    start += 1;
  }
  let end = 0;
  while (
    end < shortest - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  ) {
    end += 1;
  }
  return { start, end: before.length - end };
}

/**
 * Where a dismissed trigger starts after an edit, or null when the edit touched
 * the trigger itself.
 *
 * An edit before the trigger shifts it, an edit after it leaves it, and an edit
 * that reaches into its characters clears it: the trigger was deleted, split or
 * retyped, so the dismissal no longer describes anything.
 */
function shiftDismissal(
  start: number | null,
  before: string,
  after: string,
  triggerLength: number,
): number | null {
  if (start === null) {
    return null;
  }
  const range = editRange(before, after);
  const delta = after.length - before.length;
  if (range.end <= start) {
    return start + delta;
  }
  if (range.start >= start + triggerLength) {
    return start;
  }
  return null;
}

/**
 * Copies the field's text layout into a hidden element and measures where the
 * caret at the offset lands.
 *
 * jsdom has no layout, so every number is 0 there; the point is that the same
 * code runs in a test and in a browser and cannot throw.
 */
function mirrorCaret(
  field: HTMLInputElement | HTMLTextAreaElement,
  offset: number,
): { x: number; y: number; height: number } | null {
  const doc = field.ownerDocument;
  const view = doc.defaultView;
  const body = doc.body;
  if (view === null || body === null) {
    return null;
  }
  let style: CSSStyleDeclaration;
  try {
    style = view.getComputedStyle(field);
  } catch {
    return null;
  }
  const mirror = doc.createElement("div");
  const target = mirror.style;
  for (const property of MIRROR_STYLES) {
    const value = style.getPropertyValue(property);
    if (value !== "") {
      target.setProperty(property, value);
    }
  }
  target.setProperty("position", "absolute");
  target.setProperty("visibility", "hidden");
  target.setProperty("top", "0");
  target.setProperty("left", "-9999px");
  target.setProperty("overflow", "hidden");
  // The border widths are copied, so a content-box width plus them is the text
  // column the field has; the field's scrollbar narrows its client box, which is
  // why the width comes from clientWidth rather than offsetWidth.
  target.setProperty("box-sizing", "content-box");
  target.setProperty("border-style", "solid");
  target.setProperty("white-space", field.localName === "textarea" ? "pre-wrap" : "pre");
  const paddingLeft = Number.parseFloat(style.getPropertyValue("padding-left"));
  const paddingRight = Number.parseFloat(style.getPropertyValue("padding-right"));
  const width =
    field.clientWidth -
    (Number.isFinite(paddingLeft) ? paddingLeft : 0) -
    (Number.isFinite(paddingRight) ? paddingRight : 0);
  target.setProperty("width", Math.max(width, 0) + "px");
  const marker = doc.createElement("span");
  marker.textContent = CARET_MARKER;
  const value = field.value;
  mirror.append(value.slice(0, offset), marker, value.slice(offset));
  body.append(mirror);
  const measured = { x: marker.offsetLeft, y: marker.offsetTop, height: marker.offsetHeight };
  mirror.remove();
  return measured;
}

/** The caret's box in viewport coordinates, or null when the field cannot be
 * measured. */
function caretBoxAt(
  field: HTMLInputElement | HTMLTextAreaElement,
  offset: number,
): CaretBox | null {
  if (!field.isConnected) {
    return null;
  }
  const point = mirrorCaret(field, offset);
  if (point === null) {
    return null;
  }
  const box = field.getBoundingClientRect();
  return {
    x: box.left + point.x - field.scrollLeft,
    y: box.top + point.y - field.scrollTop,
    height: point.height,
  };
}

type MentionStates = "closed" | "open";

interface MentionEvents {
  open: undefined;
  close: undefined;
}

export const mentionMenu = defineComponent({
  name: "mention-menu",
  props: {
    /** The host's text. A present value makes the field controlled. */
    text: prop.data<string>(),
    /** The text before a host controls it. */
    defaultText: prop.text(""),
    /** Reports the field's text after every change, its own insertion included. */
    onTextChange: prop.fn<(text: string) => void>(),
    /** What starts a match: "@", "/", or several characters like "[[". An empty
     * trigger, or one containing whitespace, never matches. */
    trigger: prop.text("@"),
    /** The suggestions, in the order the host wants them. */
    items: prop.list<MentionItem>([]),
    /** Reports a chosen item, the text after the insertion and the range it
     * replaced. */
    onSelect: prop.fn<(selection: MentionSelection) => void>(),
    /** Decides which items the typed query keeps; the default matches a label or
     * keyword substring. */
    filter: prop.fn<MentionFilter>(),
    /** What replaces the trigger and query. Defaults to the trigger, the label
     * and a space. */
    insert: prop.fn<(item: MentionItem, match: MentionMatch) => string>(),
    /** Reports whether the panel is open. */
    onOpenChange: prop.fn<(open: boolean) => void>(),
    /** Disables typing, opening and selection. */
    disabled: prop.boolean(false),
    /** The field's accessible name. */
    label: prop.text(""),
    /** Placeholder text for the field. */
    placeholder: prop.text(""),
    /** The control the host types into. A textarea takes a newline and a vertical
     * resize; an input is one line. */
    field: prop.choice(MENTION_FIELDS, "textarea"),
    /** Text for a polite live region inside the panel, such as a loading state or
     * a result count. Absent leaves the region empty, and the stylesheet hides an
     * empty one. */
    status: prop.data<string>(),
    /** Id prefix for the field, the listbox and the option ids. Pass it for a
     * stable id in server-rendered output; generated when absent. */
    id: prop.text(""),
  },
  setup({ props, scope, signal, machine }) {
    // Lazy, so a host id costs no counter value.
    const autoId = lazyInstanceId("mention-menu");
    const instanceId = (): string => instanceIdFor(props.peek().id, autoId);
    const listboxId = (): string => instanceId() + "-listbox";

    const internalText = signal<string>(props.peek().defaultText);
    /** The match under the caret. Derived from the field, so the DOM is the truth
     * and this is only what the last derivation found. */
    const match = signal<MentionMatch | null>(null);
    /** The trigger offset the user dismissed with Escape; null when none. */
    const dismissed = signal<number | null>(null);
    /** The id of the highlighted suggestion. */
    const active = signal<string | undefined>(undefined);

    let fieldEl: HTMLInputElement | HTMLTextAreaElement | undefined;
    let panelEl: HTMLElement | undefined;
    let anchorEl: HTMLElement | undefined;
    let binding: PositionBinding | undefined;
    let releaseDismiss: (() => void) | undefined;
    let caretCache: { text: string; offset: number; width: number; box: CaretBox } | undefined;
    let disposed = false;

    const m = machine<MentionStates, Record<never, never>, MentionEvents>({
      initial: "closed",
      create: () => ({}),
      states: {
        closed: {
          on: {
            open: {
              guard: () => !props.peek().disabled,
              to: "open",
              effect: () => props.peek().onOpenChange?.(true),
            },
          },
        },
        open: {
          on: {
            close: {
              to: "closed",
              effect: () => {
                active.set(undefined);
                props.peek().onOpenChange?.(false);
              },
            },
          },
        },
      },
    });

    const isOpen = (): boolean => !props.peek().disabled && m.state.peek() === "open";

    const currentText = (): string => props.peek().text ?? internalText.peek();

    /** The live text: the field is what the user is editing, and the prop lags it
     * by a commit. */
    const fieldText = (): string => fieldEl?.value ?? currentText();

    const closeMenu = (): void => {
      if (m.state.peek() === "open") {
        m.send("close", undefined);
      }
    };

    const visibleEntries = (): MentionEntry[] => {
      const p = props.peek();
      const query = match.peek()?.query ?? "";
      const filter = p.filter ?? defaultMentionFilter;
      const entries: MentionEntry[] = [];
      p.items.forEach((item, index) => {
        if (query !== "" && !filter(item, query)) {
          return;
        }
        entries.push({ item, index });
      });
      return entries;
    };

    /** The visible rows as the listbox engine's options, so navigation, the active
     * row and the ends are the same code select and combobox run. The engine's
     * index is the row's position among the visible entries. */
    const navOf = (entries: readonly MentionEntry[]): IndexedOption[] =>
      indexOptions(
        entries.map((entry): ListboxOption => {
          const option: ListboxOption = {
            value: entry.item.id,
            label: entry.item.label,
            disabled: entry.item.disabled === true,
          };
          return entry.item.group === undefined ? option : { ...option, group: entry.item.group };
        }),
      );

    const highlight = (entries: readonly MentionEntry[]): void => {
      const rows = navOf(entries);
      const position = firstEnabled(rows);
      active.set(position === undefined ? undefined : entries[position]?.item.id);
    };

    /** Puts the anchor on the caret's box, or on the field's own box when the
     * caret cannot be measured (a detached field, or a document with no layout).
     */
    const placeAnchor = (): void => {
      const field = fieldEl;
      const anchor = anchorEl;
      if (field === undefined || anchor === undefined) {
        return;
      }
      const offset = field.selectionEnd ?? field.value.length;
      const cached = caretCache;
      const box =
        cached !== undefined &&
        cached.text === field.value &&
        cached.offset === offset &&
        cached.width === field.clientWidth
          ? cached.box
          : caretBoxAt(field, offset);
      if (box === null) {
        const rect = field.getBoundingClientRect();
        anchor.style.left = rect.left + "px";
        anchor.style.top = rect.top + rect.height + "px";
        anchor.style.height = "1px";
        return;
      }
      caretCache = { text: field.value, offset, width: field.clientWidth, box };
      anchor.style.left = box.x + "px";
      anchor.style.top = box.y + "px";
      anchor.style.height = Math.max(box.height, 1) + "px";
    };

    /** Re-measures the caret and asks the engine to place the panel against it.
     * Both halves matter: the engine only knows the anchor's current rect. */
    const reposition = (): void => {
      placeAnchor();
      binding?.update();
    };

    const deactivatePanel = (): void => {
      releaseDismiss?.();
      releaseDismiss = undefined;
      binding?.destroy();
      binding = undefined;
      const detached = panelEl;
      panelEl = undefined;
      // A portalled panel leaves the document with its description, but a
      // dispose that never patches would leave it under the layer root.
      detached?.remove();
    };

    const onDismiss = (_reason: DismissReason, event: Event): boolean => {
      if (!isOpen()) {
        return false;
      }
      const field = fieldEl;
      const target = event.target;
      // A press in the field is the field's own: the caret decides what happens
      // next, and closing here would close and re-open it in one gesture.
      if (field !== undefined && target instanceof Node && field.contains(target)) {
        return false;
      }
      closeMenu();
      return true;
    };

    const panelRef = (element: Element | null): void => {
      if (!(element instanceof HTMLElement)) {
        deactivatePanel();
        return;
      }
      panelEl = element;
      // The engine writes a transform in viewport coordinates, so the panel has
      // to be an overlay: position fixed is what makes those coordinates mean
      // what the engine measured.
      element.style.position = "fixed";
      element.style.left = "0";
      element.style.top = "0";
      const anchor = anchorEl;
      if (anchor === undefined) {
        return;
      }
      placeAnchor();
      binding = positionElement(anchor, element, {
        placement: "bottom-start",
        offset: CARET_OFFSET,
      });
      releaseDismiss = bindDismissals(element, onDismiss);
    };

    const fieldRef = (element: Element | null): void => {
      fieldEl =
        element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement
          ? element
          : undefined;
    };

    /**
     * Re-derives the match from the field's text and caret, and opens or closes
     * the panel to agree with it.
     *
     * This is the only place the open state is decided from the field, so every
     * way the caret can move (typing, a press, an arrow key, focus) goes through
     * one rule instead of one listener per gesture.
     */
    const sync = (): void => {
      if (disposed) {
        return;
      }
      const p = props.peek();
      const field = fieldEl;
      if (p.disabled || field === undefined) {
        match.set(null);
        closeMenu();
        return;
      }
      const caret = field.selectionEnd ?? field.value.length;
      const found = findMentionMatch(field.value, caret, p.trigger);
      const next = found !== null && dismissed.peek() !== found.start ? found : null;
      const previous = match.peek();
      const same =
        previous !== null &&
        next !== null &&
        previous.start === next.start &&
        previous.end === next.end;
      if (!same) {
        match.set(next);
      }
      if (next === null) {
        closeMenu();
        return;
      }
      if (!same) {
        // A different query is a different list, so the keyboard starts at its
        // first row again.
        highlight(visibleEntries());
      }
      if (m.state.peek() === "closed") {
        m.send("open", undefined);
      }
      reposition();
    };

    const choose = (item: MentionItem): void => {
      const p = props.peek();
      const found = match.peek();
      if (disposed || p.disabled || item.disabled === true || found === null) {
        return;
      }
      const insertion = (p.insert ?? defaultMentionInsert)(item, found);
      const edit = replaceMention(fieldText(), found, insertion);
      const field = fieldEl;
      match.set(null);
      dismissed.set(null);
      closeMenu();
      if (field !== undefined) {
        // One write of the whole text, then the caret: setting the value alone
        // would leave the caret at the end, which is the wrong place when the
        // insertion replaced a word in the middle of the text.
        field.value = edit.text;
        field.setSelectionRange(edit.caret, edit.caret);
      }
      if (p.text === undefined) {
        internalText.set(edit.text);
      }
      p.onTextChange?.(edit.text);
      p.onSelect?.({ item, text: edit.text, range: edit.range, caret: edit.caret });
      field?.focus();
    };

    /** Closes the panel and remembers that this occurrence was declined, so typing
     * on inside the same word does not bring it back. */
    const dismissMatch = (): void => {
      const found = match.peek();
      active.set(undefined);
      closeMenu();
      dismissed.set(found?.start ?? null);
    };

    const moveActive = (step: 1 | -1): void => {
      const entries = visibleEntries();
      const rows = navOf(entries);
      const position = moveEnabled(rows, resolveActive(rows, active.peek()), step);
      const entry = position === undefined ? undefined : entries[position];
      if (entry !== undefined) {
        active.set(entry.item.id);
      }
    };

    const edgeActive = (last: boolean): void => {
      const entries = visibleEntries();
      const rows = navOf(entries);
      const position = last ? lastEnabled(rows) : firstEnabled(rows);
      const entry = position === undefined ? undefined : entries[position];
      if (entry !== undefined) {
        active.set(entry.item.id);
      }
    };

    /** The highlighted item, or undefined when nothing is highlighted. */
    const activeItem = (): MentionItem | undefined => {
      const entries = visibleEntries();
      const position = resolveActive(navOf(entries), active.peek());
      return position === undefined ? undefined : entries[position]?.item;
    };

    const onInput = (event: Event): void => {
      const target = event.target;
      if (!(target instanceof HTMLTextAreaElement) && !(target instanceof HTMLInputElement)) {
        return;
      }
      const p = props.peek();
      if (disposed || p.disabled) {
        return;
      }
      const text = target.value;
      const before = currentText();
      if (p.text === undefined) {
        internalText.set(text);
      }
      p.onTextChange?.(text);
      dismissed.set(shiftDismissal(dismissed.peek(), before, text, p.trigger.length));
      caretCache = undefined;
      sync();
    };

    const onKeyDown = (event: Event): void => {
      if (!(event instanceof KeyboardEvent) || disposed || props.peek().disabled) {
        return;
      }
      const open = isOpen();
      const key = event.key;
      if (key === "ArrowDown" || key === "ArrowUp") {
        if (!open) {
          return;
        }
        event.preventDefault();
        moveActive(key === "ArrowDown" ? 1 : -1);
        return;
      }
      if (key === "Home" || key === "End") {
        if (!open) {
          return;
        }
        // Home and End are the list's keys while it is open and the caret's
        // otherwise, which is the one rule the two behaviours need.
        event.preventDefault();
        edgeActive(key === "End");
        return;
      }
      if (key === "Enter" || key === "Tab") {
        if (!open) {
          return;
        }
        const item = activeItem();
        if (item === undefined) {
          // Nothing to accept: Enter keeps the panel open (the query may still
          // narrow to a row) and Tab leaves the field.
          if (key === "Tab") {
            closeMenu();
          }
          return;
        }
        event.preventDefault();
        choose(item);
        return;
      }
      if (key === "Escape" || key === "Esc") {
        if (!open) {
          return;
        }
        // Preventing the default keeps the platform's layer listener from also
        // answering this press: one Escape, one close.
        event.preventDefault();
        dismissMatch();
      }
    };

    const onCaretMove = (): void => {
      caretCache = undefined;
      sync();
    };

    // The prop's text, applied when it changes. appliedText is what the last
    // render held, so a re-render with the same text writes nothing and a
    // keystroke's caret stays where the browser put it.
    let appliedText: string | undefined = props.peek().text;
    scope.effect(() => {
      const next = props().text;
      if (next === undefined) {
        appliedText = undefined;
        return;
      }
      if (next === appliedText) {
        return;
      }
      appliedText = next;
      caretCache = undefined;
      const field = fieldEl;
      if (field !== undefined && field.value !== next) {
        field.value = next;
        const doc = field.ownerDocument;
        if (doc.activeElement === field) {
          field.setSelectionRange(next.length, next.length);
        }
      }
      sync();
    });

    // Disabling the field while its panel is open takes the panel with it: a
    // suggestion list over a control nobody can type into is a dead overlay.
    scope.effect(() => {
      if (props().disabled) {
        match.set(null);
        active.set(undefined);
        closeMenu();
      }
    });

    return {
      api: {
        /** The text the field shows right now. */
        text(): string {
          return fieldText();
        },
        isOpen,
        /** Opens if the caret is in a trigger word, which is what a host's own
         * button is for. */
        open(): void {
          onCaretMove();
        },
        close(): void {
          closeMenu();
        },
        /** The id of the suggestion the keyboard would accept, when one is
         * highlighted. */
        activeItem(): string | undefined {
          return active.peek();
        },
        focus(): void {
          fieldEl?.focus();
        },
      },
      mount(element) {
        const doc = element.ownerDocument;
        // The anchor lives under the layer root with the panel: it is an overlay
        // coordinate, not a box in the page, and the engine measures it in the
        // space it measures the panel in.
        const anchor = doc.createElement("span");
        anchor.setAttribute("data-mention-anchor", "");
        anchor.setAttribute("aria-hidden", "true");
        const style = anchor.style;
        style.position = "fixed";
        style.width = "0";
        style.height = "1px";
        style.left = "0";
        style.top = "0";
        style.pointerEvents = "none";
        layerRoot(doc).append(anchor);
        anchorEl = anchor;
        // A textarea's value is a property, not an attribute, so the text the
        // description rendered as markup has to be written into the live control
        // too; an input already has it and a differing write would be a no-op.
        const control = fieldEl;
        if (control !== undefined) {
          const text = currentText();
          if (control.value !== text) {
            control.value = text;
          }
        }
        // The caret's viewport position moves with the page and the anchor is
        // fixed, so a scroll has to re-measure rather than only re-position.
        const view = doc.defaultView;
        const onScroll = (): void => {
          if (isOpen()) {
            reposition();
          }
        };
        view?.addEventListener("scroll", onScroll, true);
        view?.addEventListener("resize", onScroll);
        return () => {
          disposed = true;
          view?.removeEventListener("scroll", onScroll, true);
          view?.removeEventListener("resize", onScroll);
          deactivatePanel();
          anchor.remove();
          anchorEl = undefined;
          fieldEl = undefined;
          caretCache = undefined;
        };
      },
      view() {
        const p = props();
        // Read, not peek: the panel's rows, its ids and the highlight are a
        // function of the match, so a new match has to schedule a render.
        match();
        const live = !p.disabled && m.state() === "open";
        const text = p.text ?? internalText();
        const identifier = instanceId();
        let visible: MentionEntry[] = [];
        let rows: IndexedOption[] = [];
        let activeEntry: MentionEntry | undefined;
        if (live) {
          visible = visibleEntries();
          rows = navOf(visible);
          const position = resolveActive(rows, active());
          activeEntry = position === undefined ? undefined : visible[position];
        }

        const itemDescription = (position: number): Child => {
          const entry = visible[position];
          if (entry === undefined) {
            return null;
          }
          const item = entry.item;
          const itemDisabled = item.disabled === true;
          const highlighted = activeEntry === entry;
          const click = itemDisabled ? {} : { on: { click: () => choose(item) } };
          return {
            tag: "div",
            key: "item:" + item.id,
            attrs: {
              id: optionDomId(identifier, entry.index),
              role: "option",
              "aria-selected": highlighted ? "true" : "false",
              "aria-disabled": itemDisabled ? "true" : undefined,
              "data-value": item.id,
              "data-part": "item",
              "data-slot": "trigger-menu-item",
              "data-active": highlighted ? "" : undefined,
              "data-highlighted": highlighted ? "" : undefined,
              "data-disabled": itemDisabled ? "" : undefined,
            },
            ...click,
            children: [
              item.icon === undefined
                ? null
                : {
                    tag: "span",
                    attrs: {
                      "data-part": "icon",
                      "data-slot": "trigger-menu-item-icon",
                      "aria-hidden": "true",
                    },
                    children: [item.icon],
                  },
              {
                tag: "span",
                attrs: { "data-part": "label" },
                children: [item.label],
              },
              item.description === undefined
                ? null
                : {
                    tag: "span",
                    attrs: { "data-part": "hint", "data-slot": "trigger-menu-hint" },
                    children: [item.description],
                  },
            ],
          };
        };

        const sections = groupOptionSections(rows);
        const rowDescriptions: Child[] = [];
        sections.forEach((section, sectionIndex) => {
          if (sectionIndex > 0) {
            // A listbox may only own options and groups, so the rule between two
            // groups is presentational.
            rowDescriptions.push({
              tag: "div",
              key: "separator:" + String(sectionIndex),
              attrs: {
                role: "none",
                "aria-hidden": "true",
                "data-part": "separator",
                "data-slot": "trigger-menu-separator",
              },
            });
          }
          const items = section.options.map((row) => itemDescription(row.index));
          if (section.group === undefined) {
            rowDescriptions.push(...items);
            return;
          }
          rowDescriptions.push({
            tag: "div",
            key: "group:" + String(sectionIndex),
            attrs: {
              role: "group",
              "aria-label": section.group,
              "data-part": "group",
            },
            children: [
              {
                tag: "span",
                attrs: {
                  "data-part": "group-label",
                  "data-slot": "trigger-menu-group-label",
                  "aria-hidden": "true",
                },
                children: [section.group],
              },
              ...items,
            ],
          });
        });

        const emptyRow: Child =
          visible.length === 0
            ? {
                tag: "div",
                key: "empty",
                attrs: {
                  role: "status",
                  "aria-live": "polite",
                  "aria-atomic": "true",
                  "data-empty": "",
                  "data-part": "empty",
                  "data-slot": "trigger-menu-empty",
                },
                children: ["No matches"],
              }
            : null;

        const statusText = p.status;
        const statusDescription: Child = {
          tag: "div",
          key: "status",
          attrs: {
            role: "status",
            "aria-live": "polite",
            "aria-atomic": "true",
            "data-part": "status",
            "data-slot": "trigger-menu-status",
          },
          // No children at all when empty: an empty text node would make the
          // stylesheet's empty-element rule miss.
          children: statusText === undefined ? [] : [statusText],
        };

        const panel: Child = live
          ? {
              tag: "div",
              key: "panel",
              portal: true,
              ref: panelRef,
              attrs: {
                id: listboxId(),
                role: "listbox",
                "aria-label": p.label === "" ? "Suggestions" : p.label + " suggestions",
                "data-part": "panel",
                "data-slot": "trigger-menu-content",
                "data-state": "open",
                "data-trigger": p.trigger === "" ? undefined : p.trigger,
              },
              // A press on a suggestion must not take focus from the field: the
              // click's own handler is what chooses, and a blur first would close
              // the panel before the click lands.
              on: {
                pointerdown: (event) => {
                  event.preventDefault();
                },
              },
              children: [
                statusDescription,
                emptyRow,
                {
                  tag: "div",
                  key: "list",
                  attrs: {
                    // The panel is the listbox, following the reference's markup
                    // where the content element is the listbox; the scroll
                    // container between it and the rows is structural.
                    role: "presentation",
                    "data-part": "list",
                    "data-slot": "trigger-menu-list",
                    "data-count": rows.length,
                  },
                  children: rowDescriptions,
                },
              ],
            }
          : null;

        const fieldDescription: Description = {
          tag: p.field === "input" ? "input" : "textarea",
          ref: fieldRef,
          attrs: {
            // The initial text is rendered so a server render paints it; a
            // textarea's value is a property, so mount writes it again.
            value: text,
            type: p.field === "input" ? "text" : undefined,
            role: "combobox",
            id: identifier,
            placeholder: p.placeholder === "" ? undefined : p.placeholder,
            disabled: p.disabled ? true : undefined,
            autocomplete: "off",
            spellcheck: "false",
            "aria-label": p.label === "" ? undefined : p.label,
            "aria-autocomplete": "list",
            "aria-haspopup": "listbox",
            "aria-expanded": live ? "true" : "false",
            // The listbox only exists while the panel is open, so the reference
            // to it is only present then (select and combobox do the same).
            "aria-controls": live ? listboxId() : undefined,
            "aria-activedescendant":
              activeEntry === undefined ? undefined : optionDomId(identifier, activeEntry.index),
            "data-part": "input",
            "data-slot": "trigger-menu-input",
            "data-trigger": p.trigger === "" ? undefined : p.trigger,
            "data-state": live ? "open" : "closed",
            "data-disabled": p.disabled ? "" : undefined,
          },
          on: {
            input: onInput,
            keydown: onKeyDown,
            // The caret can move without an input event (a press, an arrow key,
            // Home/End while closed), and a match that no longer ends at the
            // caret is not a match.
            keyup: onCaretMove,
            pointerup: onCaretMove,
            select: onCaretMove,
            scroll: onCaretMove,
            focus: onCaretMove,
            focusout: () => {
              closeMenu();
            },
          },
        };

        return {
          tag: "div",
          attrs: {
            "data-part": "root",
            "data-slot": "mention-menu",
            "data-state": live ? "open" : "closed",
            "data-disabled": p.disabled ? "" : undefined,
            "data-trigger": p.trigger === "" ? undefined : p.trigger,
          },
          children: [fieldDescription, panel],
        };
      },
    };
  },
});
