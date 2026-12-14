// The composed text field with a listbox popup that `Combobox` and
// `Autocomplete` share when a host places the parts itself.
//
// One hook owns the field: the open state, the input's text, the query that
// filters, the highlight and the keyboard. Parts read it through a context and
// render the markup. The two components differ in what a choice does: a
// combobox keeps a value apart from the text, an autocomplete's text is its
// value. `kind` names which, and `data-slot` attributes carry it as a prefix.
//
// Items register themselves with their label and whether the query matches
// them, so the field knows the count, the labels and which groups are empty.
// The order the keys move through is read from the listbox's DOM at the moment
// a key is pressed, so items that reorder, arrive or leave while the list is
// open move the keys with them, and the highlight stays on its item by value.
//
// Focus stays in the input while the list is open: the listbox swallows the
// pointer press that would take it, and `aria-activedescendant` names the
// highlighted option. Enter clicks the highlighted option, so an option
// rendered as a link follows it.

import {
  cloneElement,
  createContext,
  createElement,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  ChangeEvent,
  ComponentPropsWithoutRef,
  FocusEvent,
  KeyboardEvent,
  MouseEvent,
  PointerEvent,
  ReactElement,
  ReactNode,
  Ref,
} from "react";
import { createPortal } from "react-dom";
import {
  comboboxSelectAllState,
  comboboxValueText,
  createDetails,
  foldSearchText,
  lastPressWasScreenReader,
  positionElement,
  resolvePlacement,
} from "@bevelo/core";
import type { ChangeDetails, ListboxOption, Placement, PopupPlacementProps } from "@bevelo/core";
import { announce } from "@bevelo/dom";
import { shallowEqualArray } from "@bevelo/runtime/equal";
import { countItems, useLoadMore } from "./load-more";
import { assignRef, buildMatchSegments, iconNode, isListItem, itemTextToMark, markSegments, nodeText } from "./compound-helpers";
import type { ListDataItem } from "./compound-helpers";
import { usePortalTarget } from "./portal-context";
import { useIsomorphicLayoutEffect } from "./primitive";

export type ListFieldKind = "combobox" | "autocomplete";
type ListData = readonly ListDataItem[];

// One reference for "no items", so a host that passes no `items` sends the same
// array every render and the kernel's identity diff sees no change.
const NO_ITEMS: ListData = [];

/** The match a field applies: on, off, a named rule, or the host's predicate. */
export type ListFieldFilter =
  | boolean
  | "contains"
  | "startsWith"
  | "fuzzy"
  | ((option: ListboxOption, query: string) => boolean);

type Matcher = (entry: { value: string; label: string; keywords?: readonly string[] | undefined }, query: string) => boolean;

function resolveMatcher(filter: ListFieldFilter | undefined): Matcher {
  if (filter === false) return () => true;
  if (typeof filter === "function") {
    return (entry, query) =>
      filter({ value: entry.value, label: entry.label, ...(entry.keywords ? { keywords: entry.keywords } : {}) } as ListboxOption, query);
  }
  const startsWith = filter === "startsWith";
  return (entry, query) => {
    const needle = foldSearchText(query);
    if (needle === "") return true;
    const hit = (text: string): boolean => {
      const folded = foldSearchText(text);
      return startsWith ? folded.startsWith(needle) : folded.includes(needle);
    };
    return hit(entry.label) || (entry.keywords?.some(hit) ?? false);
  };
}

/** The create option's key: no host value can be a NUL-prefixed string. */
export const CREATE_KEY = "\u0000create";
/** The select-all option's key. A group's own select-all adds the group to it. */
export const SELECT_ALL_KEY = "\u0000select-all";

/** The key of the select-all row covering one group, or the whole list. */
function selectAllKey(group: string | undefined): string {
  return group === undefined ? SELECT_ALL_KEY : `${SELECT_ALL_KEY}\u0000${group}`;
}

/** Whether a key names a row a select-all row covers. */
function isRowKey(key: string): boolean {
  return key !== CREATE_KEY && !key.startsWith(SELECT_ALL_KEY);
}

interface Entry {
  readonly label: string;
  readonly disabled: boolean;
  readonly visible: boolean;
  readonly group: string | undefined;
  /** What the row put in its icon part, for a trigger to show beside the value. */
  readonly icon?: ReactNode;
}

type Modality = "keyboard" | "pointer";
type Pending = "first" | "last" | "selected-first" | "selected-last" | "focus-first" | "focus-selected";

/** How long typing must pause before the count of matches is announced. */
export const COUNT_ANNOUNCE_DELAY = 500;
/** How close to the end of the list, in pixels, a scroll asks for the next page. */
export const LOAD_MORE_THRESHOLD = 8;

export function defaultCountLabel(count: number): string {
  return count === 1 ? "1 result" : `${count} results`;
}

export interface ListFieldProps extends PopupPlacementProps {
  readonly kind: ListFieldKind;
  readonly placement?: Placement | undefined;
  /** Combobox: the chosen value(s). Autocomplete: the text. */
  readonly value?: string | readonly string[] | null | undefined;
  readonly defaultValue?: string | readonly string[] | null | undefined;
  /** Controlled text, when it differs from the value. */
  readonly text?: string | undefined;
  readonly defaultText?: string | undefined;
  readonly multiple?: boolean | undefined;
  readonly maxSelected?: number | undefined;
  readonly allowCustomValue?: boolean | undefined;
  readonly open?: boolean | undefined;
  readonly defaultOpen?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly required?: boolean | undefined;
  readonly name?: string | undefined;
  readonly form?: string | undefined;
  readonly loop?: boolean | undefined;
  readonly autoHighlight?: boolean | undefined;
  readonly inlineComplete?: boolean | undefined;
  readonly openOnFocus?: boolean | undefined;
  readonly submitOnSelect?: boolean | undefined;
  readonly status?: string | undefined;
  readonly items?: ListData | undefined;
  readonly emptyItems?: ListData | undefined;
  readonly itemToLabel?: ((value: string) => string) | undefined;
  /** The compound parts, read for the rows a host declared among them. */
  readonly children?: ReactNode;
  readonly filter?: ListFieldFilter | undefined;
  readonly container?:
    | HTMLElement
    | DocumentFragment
    | null
    | (() => HTMLElement | DocumentFragment | null | undefined)
    | undefined;
  readonly onChange?: ((value: never, details: ChangeDetails<string>) => void) | undefined;
  readonly onInput?: ((text: string) => void) | undefined;
  readonly onOpenChange?: ((open: boolean, details: ChangeDetails<string>) => void) | undefined;
  readonly onHighlight?: ((value: string | undefined, details: { readonly index: number }) => void) | undefined;
  readonly onSubmit?: ((text: string) => void) | undefined;
  /** Asks for the next page. Called when the highlight reaches the last row or the list is scrolled near its end. */
  readonly onLoadMore?: (() => void | Promise<void>) | undefined;
  /** The status row shown at the end of the list while `onLoadMore` is pending. */
  readonly loadingMoreLabel?: string | undefined;
  /** Says how many rows match, once typing pauses. */
  readonly getCountLabel?: ((count: number) => string) | undefined;
  /** Says that a chip was removed, from its label. */
  readonly getRemovedLabel?: ((label: string) => string) | undefined;
}

/** The hidden chips' count, which a chips row's overflow part shows. */
const ChipsHiddenContext = createContext<number>(0);

export interface ListFieldScope {
  readonly kind: ListFieldKind;
  readonly ids: { readonly input: string; readonly label: string; readonly listbox: string };
  readonly optionId: (key: string) => string;
  readonly open: boolean;
  readonly modality: Modality;
  readonly displayed: string;
  readonly query: string;
  readonly active: string | undefined;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly required: boolean;
  readonly multiple: boolean;
  readonly values: readonly string[];
  readonly maxSelected: number | undefined;
  readonly status: string;
  readonly items: ListData;
  readonly count: number;
  /** Whether a select-all row's rows are all, some or none chosen. */
  readonly selectAllState: (group?: string) => {
    readonly checked: boolean;
    readonly indeterminate: boolean;
  };
  readonly createText: string;
  readonly inline: boolean;
  readonly matches: Matcher;
  readonly labelFor: (value: string) => string;
  /** What a row put in its icon part, for a trigger to show beside the value. */
  readonly iconFor: (value: string) => ReactNode;
  /** Whether any row on show placed an icon. */
  readonly hasIcons: boolean;
  readonly groupVisible: (group: string) => boolean;
  readonly register: (key: string, entry: Entry) => () => void;
  readonly setActive: (key: string | undefined, modality: Modality) => void;
  readonly setModality: (modality: Modality) => void;
  readonly choose: (key: string, event?: unknown) => void;
  readonly remove: (value: string, event?: unknown) => void;
  readonly selectAll: (event?: unknown, group?: string) => void;
  readonly clear: (event?: unknown) => void;
  readonly toggleFromTrigger: (event: MouseEvent<HTMLElement>, virtual: boolean) => void;
  readonly openFromKey: (pending: Pending) => void;
  readonly finishCreate: () => void;
  /** What a controller drives: the same paths a gesture takes, without an event. */
  readonly imperative: {
    readonly open: () => void;
    readonly close: () => void;
    readonly typeText: (text: string) => void;
    readonly setValue: (value: string | readonly string[] | null) => void;
    readonly visible: () => string[];
  };
  readonly focusInput: () => void;
  /** Whether focus is on a row, as after a screen reader's tap, rather than in the input. */
  readonly listFocused: boolean;
  /** Keys for a row that has focus: arrows move it, Escape closes the list. */
  readonly onOptionKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  /** Closes the list when focus leaves it for somewhere outside the field. */
  readonly leaveList: (event: FocusEvent<HTMLElement>) => void;
  /** Asks for the next page, when there is one and none is pending. */
  readonly requestMore: () => void;
  /** Whether a request for the next page is in flight. */
  readonly loadingMore: boolean;
  readonly loadingMoreLabel: string;
  /** Marks a status part as present, so the count is not announced twice. */
  readonly registerStatus: () => () => void;
  readonly inputProps: (own: ComponentPropsWithoutRef<"input">) => Record<string, unknown>;
  readonly inputRef: { current: HTMLInputElement | null };
  readonly anchorRef: { current: HTMLElement | null };
  readonly listRef: { current: HTMLElement | null };
  readonly contentRef: { current: HTMLElement | null };
  readonly rootRef: { current: HTMLElement | null };
  readonly placement: ReturnType<typeof resolvePlacement>;
  readonly containerElement: HTMLElement | DocumentFragment | undefined;
}

export const ListFieldContext = createContext<ListFieldScope | null>(null);
const GroupContext = createContext<{ readonly id: string; readonly labelId: string } | null>(null);
const ItemContext = createContext<{ readonly label: string; readonly selected: boolean } | null>(null);
const ChipContext = createContext<{ readonly value: string } | null>(null);

export function useListField(): ListFieldScope | null {
  return useContext(ListFieldContext);
}

function toValues(value: string | readonly string[] | null | undefined): string[] {
  if (Array.isArray(value)) return [...(value as readonly string[])];
  return typeof value === "string" && value !== "" ? [value] : [];
}

/** Labels that `items` data carries, so a value's label is known before the list renders. */
function collectLabels(items: ListData | undefined, into: Map<string, string>): void {
  for (const item of items ?? []) {
    if (typeof item === "string") into.set(item, item);
    else if ("items" in item && Array.isArray(item.items)) collectLabels(item.items as ListData, into);
    else if ("value" in item && typeof item.value === "string") into.set(item.value, item.label ?? item.value);
  }
}

/**
 * Reads the rows a host declared as children, so a chosen value has its label
 * and its icon before the list has ever been in the page.
 */
function collectDeclared(
  node: ReactNode,
  labels: Map<string, string>,
  icons: Map<string, ReactNode>,
): void {
  if (Array.isArray(node)) {
    for (const child of node) collectDeclared(child as ReactNode, labels, icons);
    return;
  }
  if (!isValidElement(node)) return;
  const props = node.props as Record<string, unknown>;
  const kids = props["children"] as ReactNode;
  if (isListItem(node.type)) {
    const value = typeof props["value"] === "string" ? props["value"] : undefined;
    if (value === undefined) return;
    const given = typeof props["label"] === "string" ? props["label"] : undefined;
    const label = given ?? (typeof kids === "function" ? value : nodeText(kids) || value);
    if (!labels.has(value)) labels.set(value, label);
    if (typeof kids !== "function") {
      const icon = iconNode(kids);
      if (icon !== undefined && !icons.has(value)) icons.set(value, icon);
    }
    return;
  }
  if (typeof kids !== "function") collectDeclared(kids, labels, icons);
}

/** The keys the arrow keys move through, in the order the listbox shows them. */
function navKeys(list: HTMLElement | null): string[] {
  if (list === null) return [];
  const keys: string[] = [];
  for (const el of list.querySelectorAll<HTMLElement>('[role="option"][data-key]')) {
    if (el.getAttribute("aria-disabled") === "true" || el.closest("[hidden]") !== null) continue;
    keys.push(el.dataset["key"]!);
  }
  return keys;
}

function contains(node: HTMLElement | null, target: unknown): boolean {
  return node !== null && target instanceof Node && node.contains(target);
}

/** Owns a composed field; the returned scope is what its parts read. */
export function useListFieldRoot(props: ListFieldProps): ListFieldScope {
  const {
    kind,
    multiple = false,
    maxSelected,
    allowCustomValue = false,
    disabled = false,
    readOnly = false,
    required = false,
    loop = kind === "combobox",
    autoHighlight = false,
    inlineComplete = false,
    openOnFocus = false,
    submitOnSelect = false,
    itemToLabel,
  } = props;
  const isCombobox = kind === "combobox";
  const latest = useRef(props);
  latest.current = props;
  const report = <K extends "onChange" | "onInput" | "onOpenChange" | "onHighlight" | "onSubmit">(
    key: K,
    ...args: unknown[]
  ): void => {
    (latest.current[key] as ((...a: unknown[]) => void) | undefined)?.(...args);
  };

  const idBase = useId().replace(/[^A-Za-z0-9_-]/gu, "");
  const ids = useMemo(
    () => ({ input: `${idBase}-input`, label: `${idBase}-label`, listbox: `${idBase}-listbox` }),
    [idBase],
  );
  const optionIndex = useRef(new Map<string, number>());
  const optionId = useCallback(
    (key: string) => {
      let index = optionIndex.current.get(key);
      if (index === undefined) {
        index = optionIndex.current.size;
        optionIndex.current.set(key, index);
      }
      return `${idBase}-option-${index}`;
    },
    [idBase],
  );

  const inputRef = useRef<HTMLInputElement | null>(null);
  const anchorRef = useRef<HTMLElement | null>(null);
  const listRef = useRef<HTMLElement | null>(null);
  const contentRef = useRef<HTMLElement | null>(null);
  const rootRef = useRef<HTMLElement | null>(null);

  // The registry: every mounted option, with whether the query matches it.
  const entries = useRef(new Map<string, Entry>());
  const knownLabels = useRef(new Map<string, string>());
  const knownIcons = useRef(new Map<string, ReactNode>());
  const [version, bump] = useState(0);
  const register = useCallback((key: string, entry: Entry) => {
    entries.current.set(key, entry);
    if (isRowKey(key)) {
      knownLabels.current.set(key, entry.label);
      if (entry.icon !== undefined) knownIcons.current.set(key, entry.icon);
    }
    bump((n) => n + 1);
    return () => {
      if (entries.current.get(key) === entry) {
        entries.current.delete(key);
        bump((n) => n + 1);
      }
    };
  }, []);
  collectLabels(props.items, knownLabels.current);
  collectLabels(props.emptyItems, knownLabels.current);
  collectDeclared(props.children, knownLabels.current, knownIcons.current);
  const labelFor = useCallback(
    (value: string) => itemToLabel?.(value) ?? knownLabels.current.get(value) ?? value,
    // The registry's labels change with `version`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [itemToLabel, version],
  );
  const iconFor = useCallback(
    (value: string) => knownIcons.current.get(value),
    // The registry's icons change with `version`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [version],
  );

  // The value. A combobox's is its chosen values; an autocomplete's is its text.
  const [ownValues, setOwnValues] = useState<string[]>(() => (isCombobox ? toValues(props.defaultValue) : []));
  const values = isCombobox ? (props.value === undefined ? ownValues : toValues(props.value)) : [];
  const valuesRef = useRef(values);
  valuesRef.current = values;
  const defaultText = typeof props.defaultValue === "string" ? props.defaultValue : "";
  const [ownText, setOwnText] = useState(() => props.defaultText ?? (isCombobox ? "" : defaultText));
  // A combobox shows its value's label until the user types; `draft` is what they typed.
  const [draft, setDraft] = useState<string | null>(() => (props.defaultText ? props.defaultText : null));
  const [query, setQuery] = useState(() => props.defaultText ?? (isCombobox ? "" : defaultText));
  const [completion, setCompletion] = useState<string | undefined>(undefined);
  const autocompleteText = (typeof props.value === "string" ? props.value : undefined) ?? props.text ?? ownText;
  const displayed = isCombobox
    ? props.text ?? draft ?? (multiple || values.length === 0 ? "" : labelFor(values[0]!))
    : completion ?? autocompleteText;
  const restoreOnEscape = useRef<string[] | null>(null);
  const composing = useRef(false);

  const [ownOpen, setOwnOpen] = useState(props.defaultOpen === true);
  const open = !disabled && (props.open ?? ownOpen);
  const openNow = useRef(open);
  openNow.current = open;
  // Focus on a row, as after a screen reader's tap: arrows move real focus, and
  // the input has no active descendant.
  const [listFocused, setListFocused] = useState(false);
  const listFocusRef = useRef(false);
  const setFocusMode = (next: boolean): void => {
    listFocusRef.current = next;
    setListFocused(next);
  };
  const more = useLoadMore({
    onLoadMore: props.onLoadMore,
    rows: props.items === undefined ? entries.current.size : countItems(props.items),
    query,
    open,
    blocked: disabled || readOnly,
  });
  // The one timer for the count that is announced once typing pauses.
  const countTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const statusParts = useRef(0);
  const cancelCount = (): void => {
    clearTimeout(countTimer.current);
    countTimer.current = undefined;
  };
  useEffect(() => cancelCount, []);
  const [activeKey, setActiveKey] = useState<string | undefined>(undefined);
  const [modality, setModality] = useState<Modality>("keyboard");
  const [pending, setPending] = useState<Pending | null>(null);
  const [inlinePending, setInlinePending] = useState<string | null>(null);
  // A selection to draw once the input shows `text`.
  const selection = useRef<{ readonly text: string; readonly start: number; readonly end: number } | null>(null);

  const activeEntry = activeKey === undefined ? undefined : entries.current.get(activeKey);
  const active = open && activeEntry?.visible === true && !activeEntry.disabled ? activeKey : undefined;

  const matches = useMemo(() => resolveMatcher(props.filter), [props.filter]);
  let count = 0;
  // The rows a select-all row covers: the ones it would actually choose.
  const visibleGroups = new Set<string>();
  for (const [key, entry] of entries.current) {
    if (!entry.visible) continue;
    if (entry.group !== undefined) visibleGroups.add(entry.group);
    if (isRowKey(key)) count += 1;
  }
  const trimmedDraft = isCombobox ? (draft ?? "").trim() : "";
  const createText =
    trimmedDraft !== "" &&
    ![...entries.current].some(
      ([key, entry]) => key !== CREATE_KEY && foldSearchText(entry.label) === foldSearchText(trimmedDraft),
    )
      ? trimmedDraft
      : "";

  const emitValues = (next: string[], reason: string, event?: unknown): boolean => {
    const details = createDetails({ reason, ...(event === undefined ? {} : { event }) });
    report("onChange", multiple ? next : (next[0] ?? null), details);
    if (details.canceled) return false;
    if (latest.current.value === undefined) setOwnValues(next);
    return true;
  };
  const emitText = (
    next: string,
    reason: string,
    event?: unknown,
    item?: { readonly value: string; readonly label: string },
  ): void => {
    const details = Object.assign(createDetails({ reason, ...(event === undefined ? {} : { event }) }), item ? { item } : {});
    report("onChange", next, details);
    if (!details.canceled && latest.current.value === undefined && latest.current.text === undefined) setOwnText(next);
  };

  const setOpen = (next: boolean, reason: string, event?: unknown): boolean => {
    if (disabled || (readOnly && next) || next === open) return next === open;
    const details = createDetails({ reason, ...(event === undefined ? {} : { event }) });
    report("onOpenChange", next, details);
    if (details.canceled) return false;
    if (latest.current.open === undefined) setOwnOpen(next);
    if (!next) {
      setActiveKey(undefined);
      setPending(null);
      setFocusMode(false);
      cancelCount();
    }
    return true;
  };

  const focusInput = useCallback(() => {
    setFocusMode(false);
    if (typeof document !== "undefined" && document.activeElement !== inputRef.current) inputRef.current?.focus();
    // `setFocusMode` only writes refs and a stable state setter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Says how many rows match, unless a status part or the empty part already says it. */
  const scheduleCount = (): void => {
    cancelCount();
    countTimer.current = setTimeout(() => {
      countTimer.current = undefined;
      if (!openNow.current || statusParts.current > 0) return;
      let rows = 0;
      for (const [key, entry] of entries.current) {
        if (entry.visible && isRowKey(key)) rows += 1;
      }
      if (rows === 0) return;
      const label = latest.current.getCountLabel ?? defaultCountLabel;
      announce(label(rows));
    }, COUNT_ANNOUNCE_DELAY);
  };

  /** Accepts the typed text as a value of its own, when the field allows one. */
  const commitCustom = (reason: string, event?: unknown): boolean => {
    const custom = (draft ?? "").trim();
    if (!allowCustomValue || custom === "") return false;
    if (emitValues(multiple ? [...valuesRef.current, custom] : [custom], reason, event)) {
      knownLabels.current.set(custom, custom);
    }
    setDraft(null);
    setQuery("");
    return true;
  };

  /** Closes without choosing: the text goes back to what the value says. */
  const dismiss = (reason: string, event?: unknown): void => {
    setOpen(false, reason, event);
    restoreOnEscape.current = null;
    if (isCombobox) {
      if (commitCustom(reason, event)) return;
      setDraft(null);
      setQuery("");
    } else if (completion !== undefined) {
      setCompletion(undefined);
      emitText(completion, reason, event);
    }
  };

  const setActive = useCallback((key: string | undefined, next: Modality) => {
    setActiveKey(key);
    setModality(next);
  }, []);

  const move = (step: "next" | "previous" | "first" | "last"): void => {
    const keys = navKeys(listRef.current);
    if (keys.length === 0) return;
    const at = active === undefined ? -1 : keys.indexOf(active);
    let index: number;
    if (step === "first") index = 0;
    else if (step === "last") index = keys.length - 1;
    else if (at === -1) index = step === "next" ? 0 : keys.length - 1;
    else if (step === "next") index = at + 1 >= keys.length ? (loop ? 0 : at) : at + 1;
    else index = at - 1 < 0 ? (loop ? keys.length - 1 : at) : at - 1;
    const key = keys[index]!;
    setActive(key, "keyboard");
    if (listFocusRef.current) document.getElementById(optionId(key))?.focus();
    if (inlineComplete && key !== CREATE_KEY) setCompletion(entries.current.get(key)?.label);
  };

  // The highlight on the last row asks for the next page.
  useIsomorphicLayoutEffect(() => {
    if (active === undefined || modality !== "keyboard") return;
    const keys = navKeys(listRef.current);
    if (keys[keys.length - 1] === active) more.request();
    // Only a move of the highlight asks; rows arriving do not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, modality]);

  // Highlights asked for before the list rendered: an arrow key on a closed
  // field, a trigger, or a field that highlights its first match while typing.
  useIsomorphicLayoutEffect(() => {
    if (pending === null || !open) return;
    const keys = navKeys(listRef.current);
    const selected = keys.find((key) => valuesRef.current.includes(key));
    let key: string | undefined;
    if (pending === "first" || pending === "focus-first") key = keys[0];
    else if (pending === "last") key = keys[keys.length - 1];
    else if (pending === "selected-first" || pending === "focus-selected") key = selected ?? keys[0];
    else key = selected ?? keys[keys.length - 1];
    setPending(null);
    setActiveKey(key);
    if ((pending === "focus-first" || pending === "focus-selected") && key !== undefined) {
      setFocusMode(true);
      document.getElementById(optionId(key))?.focus();
    }
  });

  // Inline completion: once the list shows what was typed, the first item that
  // starts with it fills in the rest, selected after the caret.
  useIsomorphicLayoutEffect(() => {
    if (inlinePending === null || !open) return;
    const keys = navKeys(listRef.current);
    if (keys.length === 0) {
      for (const [k, entry] of entries.current) {
        if (isRowKey(k) && entry.visible && !entry.disabled) return;
      }
    }
    const typed = inlinePending;
    setInlinePending(null);
    const folded = foldSearchText(typed);
    const key = keys.find(
      (candidate) => candidate !== CREATE_KEY && foldSearchText(entries.current.get(candidate)?.label ?? "").startsWith(folded),
    );
    if (key === undefined || folded === "") return;
    const label = entries.current.get(key)!.label;
    setActiveKey(key);
    const completed = typed + label.slice(typed.length);
    setCompletion(completed);
    selection.current = { text: completed, start: typed.length, end: completed.length };
  });
  useIsomorphicLayoutEffect(() => {
    const range = selection.current;
    const input = inputRef.current;
    if (range === null || input === null || input.value !== range.text) return;
    selection.current = null;
    input.setSelectionRange(range.start, range.end);
  });

  // The highlighted option stays in view while the keys move it.
  useIsomorphicLayoutEffect(() => {
    if (active === undefined || modality !== "keyboard") return;
    const el = typeof document === "undefined" ? null : document.getElementById(optionId(active));
    el?.scrollIntoView?.({ block: "nearest" });
  }, [active, modality, optionId]);

  const reportedActive = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (reportedActive.current === active) return;
    reportedActive.current = active;
    const keys = navKeys(listRef.current);
    report("onHighlight", active, { index: active === undefined ? -1 : keys.indexOf(active) });
  });

  // A press outside the field and its list closes the list.
  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const onPointerDown = (event: Event): void => {
      if (contains(rootRef.current, event.target) || contains(contentRef.current, event.target)) return;
      dismissRef.current("outside-press", event);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [open]);
  const dismissRef = useRef(dismiss);
  dismissRef.current = dismiss;

  // A form reset puts the default value back.
  const resetRef = useRef<() => void>(() => {});
  resetRef.current = () => {
    restoreOnEscape.current = null;
    setCompletion(undefined);
    if (isCombobox) {
      const initial = toValues(latest.current.defaultValue);
      if (!shallowEqualArray(initial, valuesRef.current)) emitValues(initial, "form-reset");
      setDraft(null);
      setQuery("");
    } else {
      if (autocompleteText !== defaultText) emitText(defaultText, "form-reset");
      setQuery(defaultText);
    }
  };
  useEffect(() => {
    const formEl = inputRef.current?.form;
    if (!formEl) return;
    const onReset = (): void => resetRef.current();
    formEl.addEventListener("reset", onReset);
    return () => formEl.removeEventListener("reset", onReset);
  });

  const choose = (key: string, event?: unknown): void => {
    if (disabled || readOnly) return;
    const entry = entries.current.get(key);
    if (entry === undefined || entry.disabled) return;
    if (key.startsWith(SELECT_ALL_KEY)) {
      selectAll(event, entry.group);
      return;
    }
    if (!isCombobox) {
      setCompletion(undefined);
      setQuery(entry.label);
      emitText(entry.label, "item-press", event, { value: key, label: entry.label });
      setOpen(false, "item-press", event);
      focusInput();
      if (submitOnSelect) report("onSubmit", entry.label);
      return;
    }
    restoreOnEscape.current = null;
    if (multiple) {
      const current = valuesRef.current;
      const selected = current.includes(key);
      if (!selected && maxSelected !== undefined && current.length >= maxSelected) return;
      if (emitValues(selected ? current.filter((v) => v !== key) : [...current, key], "item-press", event)) {
        setDraft(null);
        setQuery("");
      }
      focusInput();
      return;
    }
    emitValues([key], "item-press", event);
    setDraft(null);
    setQuery("");
    setOpen(false, "item-press", event);
    focusInput();
  };

  const remove = (value: string, event?: unknown): void => {
    if (disabled || readOnly) return;
    if (!emitValues(valuesRef.current.filter((v) => v !== value), "chip-remove", event)) return;
    const label = labelFor(value);
    announce(latest.current.getRemovedLabel?.(label) ?? `${label} removed`);
  };

  /** The rows a select-all row covers: the enabled ones on show, in its group. */
  const covered = (group: string | undefined): string[] =>
    [...entries.current]
      .filter(
        ([key, entry]) =>
          isRowKey(key) && entry.visible && !entry.disabled && (group === undefined || entry.group === group),
      )
      .map(([key]) => key);

  const selectAllState = (
    group?: string,
  ): { readonly checked: boolean; readonly indeterminate: boolean } => {
    const rows = covered(group);
    const chosen = rows.filter((key) => values.includes(key)).length;
    return comboboxSelectAllState(chosen, rows.length);
  };

  const selectAll = (event?: unknown, group?: string): void => {
    if (disabled || readOnly || !multiple) return;
    const rows = covered(group);
    const all = rows.length > 0 && rows.every((v) => valuesRef.current.includes(v));
    emitValues(
      all
        ? valuesRef.current.filter((v) => !rows.includes(v))
        : [...new Set([...valuesRef.current, ...rows])],
      "select-all",
      event,
    );
  };

  const clear = (event?: unknown): void => {
    if (disabled || readOnly) return;
    restoreOnEscape.current = null;
    setCompletion(undefined);
    setQuery("");
    setActiveKey(undefined);
    if (isCombobox) {
      emitValues([], "clear-press", event);
      setDraft(null);
    } else {
      emitText("", "clear-press", event);
    }
    report("onInput", "");
    focusInput();
  };

  const openFromKey = (next: Pending): void => {
    setModality("keyboard");
    if (open) {
      move(next === "last" || next === "selected-last" ? "last" : "first");
      return;
    }
    if (setOpen(true, "keyboard")) setPending(next);
  };

  const toggleFromTrigger = (event: MouseEvent<HTMLElement>, virtual: boolean): void => {
    if (disabled) return;
    if (open) {
      dismiss("trigger-press", event);
      focusInput();
      return;
    }
    setModality(event.detail === 0 || virtual ? "keyboard" : "pointer");
    if (!setOpen(true, "trigger-press", event)) return;
    if (virtual) setPending("focus-selected");
    else focusInput();
  };

  const imperative = {
    open: () => {
      setOpen(true, "imperative");
    },
    close: () => dismiss("imperative"),
    typeText: (text: string) => {
      if (disabled || readOnly) return;
      if (isCombobox) setDraft(text);
      else emitText(text, "imperative");
      setQuery(text);
      report("onInput", text);
      setOpen(true, "imperative");
    },
    setValue: (next: string | readonly string[] | null) => {
      restoreOnEscape.current = null;
      if (isCombobox) {
        emitValues(toValues(next), "imperative");
        setDraft(null);
        setQuery("");
      } else {
        const text = typeof next === "string" ? next : "";
        emitText(text, "imperative");
        setQuery(text);
      }
    },
    visible: () => navKeys(listRef.current),
  };

  const finishCreate = (): void => {
    setOpen(false, "item-press");
    setDraft(null);
    setQuery("");
  };

  const typed = (text: string, event: ChangeEvent<HTMLInputElement>): void => {
    const nativeEvent = event.nativeEvent as InputEvent;
    const isComposing = composing.current || nativeEvent.isComposing === true;
    if (isCombobox) {
      setDraft(text);
      if (!isComposing) setQuery(text);
      if (!multiple && text === "" && valuesRef.current.length > 0) {
        const previous = valuesRef.current;
        if (emitValues([], "input-change", event)) restoreOnEscape.current = previous;
      }
    } else {
      setCompletion(undefined);
      emitText(text, "input-change", event);
      if (!isComposing) setQuery(text);
    }
    report("onInput", text);
    if (!open) setOpen(true, "input-change", event);
    setActiveKey(undefined);
    setModality("keyboard");
    if (!isComposing) scheduleCount();
    const inserting = typeof nativeEvent.inputType !== "string" || nativeEvent.inputType.startsWith("insert");
    if (inlineComplete && !isComposing && inserting) setInlinePending(text);
    else if (autoHighlight && !isComposing) setPending("first");
  };

  /** Closes the list on Escape, and puts back the value the list was showing. */
  const escapeList = (event: unknown): void => {
    setOpen(false, "escape-key", event);
    if (isCombobox) {
      const previous = restoreOnEscape.current;
      restoreOnEscape.current = null;
      if (previous !== null) emitValues(previous, "escape-key", event);
      setDraft(null);
      setQuery("");
    } else {
      setCompletion(undefined);
    }
  };

  /** Keys on a row that has focus, after a screen reader's tap. */
  const onOptionKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    if (!listFocusRef.current || event.target !== event.currentTarget || event.defaultPrevented) return;
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp":
        event.preventDefault();
        move(event.key === "ArrowDown" ? "next" : "previous");
        return;
      case "Home":
      case "End":
        event.preventDefault();
        move(event.key === "Home" ? "first" : "last");
        return;
      case "Escape":
        event.preventDefault();
        escapeList(event);
        focusInput();
        return;
      default:
    }
  };

  /** Focus left the list and the field: the list closes. */
  const leaveList = (event: FocusEvent<HTMLElement>): void => {
    if (!listFocusRef.current) return;
    const next = event.relatedTarget;
    if (contains(rootRef.current, next) || contains(contentRef.current, next)) return;
    dismiss("focus-out", event);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (disabled || event.nativeEvent.isComposing) return;
    const input = event.currentTarget;
    const caretAtStart = input.selectionStart === 0 && input.selectionEnd === 0;
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp": {
        event.preventDefault();
        const down = event.key === "ArrowDown";
        if (!open) {
          if (readOnly) return;
          if (setOpen(true, "keyboard", event)) setPending(down ? "selected-first" : "selected-last");
          setModality("keyboard");
          return;
        }
        move(down ? "next" : "previous");
        return;
      }
      case "Home":
        if (!open || completion !== undefined) break;
        event.preventDefault();
        move("first");
        return;
      case "End":
        if (completion !== undefined) {
          setCompletion(undefined);
          setQuery(completion);
          emitText(completion, "input-commit", event);
          return;
        }
        if (!open) break;
        event.preventDefault();
        move("last");
        return;
      case "Enter": {
        if (open && active !== undefined) {
          event.preventDefault();
          document.getElementById(optionId(active))?.click();
          return;
        }
        if (isCombobox) {
          if (commitCustom("input-commit", event)) {
            event.preventDefault();
            setOpen(false, "input-commit", event);
          } else if (open) {
            event.preventDefault();
          }
          return;
        }
        const text = completion ?? autocompleteText;
        if (completion !== undefined) {
          setCompletion(undefined);
          emitText(completion, "input-commit", event);
        }
        setOpen(false, "input-commit", event);
        report("onSubmit", text);
        return;
      }
      case "Escape":
        if (!open) return;
        event.preventDefault();
        escapeList(event);
        return;
      case "ArrowRight":
        if (completion !== undefined) {
          setCompletion(undefined);
          setQuery(completion);
          emitText(completion, "input-commit", event);
        }
        return;
      case "Backspace":
        if (isCombobox && multiple && caretAtStart && displayed === "" && valuesRef.current.length > 0) {
          event.preventDefault();
          remove(valuesRef.current[valuesRef.current.length - 1]!, event);
        }
        return;
      case "ArrowLeft":
        if (isCombobox && multiple && caretAtStart) {
          const chips = visibleChips(rootRef.current);
          const last = chips[chips.length - 1];
          if (last !== undefined) {
            event.preventDefault();
            last.focus();
          }
        }
        return;
      default:
    }
  };

  const inputProps = (own: ComponentPropsWithoutRef<"input">): Record<string, unknown> => ({
    type: "text",
    id: ids.input,
    role: "combobox",
    autoComplete: "off",
    "aria-autocomplete": inlineComplete ? "both" : "list",
    "aria-expanded": open ? "true" : "false",
    "aria-controls": open ? ids.listbox : undefined,
    "aria-activedescendant": active === undefined || listFocused ? undefined : optionId(active),
    "data-part": "input",
    "data-slot": `${kind}-input`,
    "data-state": open ? "open" : "closed",
    disabled,
    readOnly,
    ...(isCombobox
      ? { required: required && values.length === 0 }
      : {
          required,
          ...(props.name === undefined ? {} : { name: props.name }),
          ...(props.form === undefined ? {} : { form: props.form }),
        }),
    ...own,
    value: displayed,
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      if (!readOnly) typed(event.currentTarget.value, event);
      own.onChange?.(event);
    },
    onCompositionStart: (event: React.CompositionEvent<HTMLInputElement>) => {
      composing.current = true;
      own.onCompositionStart?.(event);
    },
    onCompositionEnd: (event: React.CompositionEvent<HTMLInputElement>) => {
      composing.current = false;
      setQuery(event.currentTarget.value);
      own.onCompositionEnd?.(event);
    },
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
      own.onKeyDown?.(event);
      if (!event.defaultPrevented) onKeyDown(event);
    },
    onPointerDown: (event: PointerEvent<HTMLInputElement>) => {
      own.onPointerDown?.(event);
      // A tap on the input is for typing, whatever the list was showing.
      setFocusMode(false);
      if (event.button === 0 && !open && !readOnly && !disabled) {
        setModality("pointer");
        setOpen(true, "input-press", event);
      }
    },
    onFocus: (event: FocusEvent<HTMLInputElement>) => {
      own.onFocus?.(event);
      setFocusMode(false);
      if (openOnFocus && !open && !readOnly) setOpen(true, "focus", event);
    },
    onBlur: (event: FocusEvent<HTMLInputElement>) => {
      own.onBlur?.(event);
      const next = event.relatedTarget;
      if (contains(rootRef.current, next) || contains(contentRef.current, next)) return;
      dismiss("focus-out", event);
    },
  });

  const resolvedContainer = typeof props.container === "function" ? props.container() : props.container;
  const inherited = usePortalTarget();
  const placement = useMemo(
    () =>
      resolvePlacement({
        placement: props.placement,
        side: props.side,
        align: props.align,
        offset: props.offset,
        alignOffset: props.alignOffset,
        padding: props.padding,
        boundary: props.boundary,
        defaultPlacement: "bottom-start",
        defaultOffset: 4,
      }),
    [props.placement, props.side, props.align, props.offset, props.alignOffset, props.padding, props.boundary],
  );
  const registerStatus = useCallback(() => {
    statusParts.current += 1;
    return () => {
      statusParts.current -= 1;
    };
  }, []);

  return {
    kind,
    ids,
    optionId,
    open,
    modality,
    displayed,
    query: isCombobox ? query : (props.text ?? query),
    active,
    disabled,
    readOnly,
    required,
    multiple,
    values,
    maxSelected,
    status: props.status ?? "idle",
    items: (query.trim() === "" && props.emptyItems !== undefined ? props.emptyItems : props.items) ?? NO_ITEMS,
    count,
    selectAllState,
    createText,
    inline: inlineComplete,
    matches,
    labelFor,
    iconFor,
    hasIcons: knownIcons.current.size > 0,
    groupVisible: (group) => visibleGroups.has(group),
    register,
    setActive,
    setModality,
    choose,
    remove,
    selectAll,
    clear,
    toggleFromTrigger,
    openFromKey,
    finishCreate,
    imperative,
    focusInput,
    listFocused,
    onOptionKeyDown,
    leaveList,
    requestMore: more.request,
    loadingMore: more.loading,
    loadingMoreLabel: props.loadingMoreLabel ?? "Loading more…",
    registerStatus,
    inputProps,
    inputRef,
    anchorRef,
    listRef,
    contentRef,
    rootRef,
    placement,
    containerElement: (resolvedContainer === null ? undefined : resolvedContainer) ?? inherited,
  };
}

type ClassName<State> = string | ((state: State) => string | undefined) | undefined;
function className<State>(value: ClassName<State>, state: State): string | undefined {
  return typeof value === "function" ? value(state) : value;
}

/** The field's root: the element the parts sit in, plus the form's hidden values. */
export function ListFieldRoot({
  scope,
  element,
  children,
}: {
  readonly scope: ListFieldScope;
  readonly element: Record<string, unknown> & { readonly ref?: Ref<HTMLElement> | undefined };
  readonly children?: ReactNode;
}): ReactNode {
  const { ref, name, form, ...rest } = element as Record<string, unknown> & {
    ref?: Ref<HTMLElement>;
    name?: string;
    form?: string;
  };
  const hidden =
    scope.kind === "combobox" && typeof name === "string"
      ? scope.values.map((value) =>
          createElement("input", {
            key: value,
            type: "hidden",
            name,
            value,
            disabled: scope.disabled,
            ...(typeof form === "string" ? { form } : {}),
          }),
        )
      : null;
  const mergedRef = useCallback(
    (node: HTMLElement | null) => {
      scope.rootRef.current = node;
      assignRef(ref, node);
    },
    [scope.rootRef, ref],
  );
  return createElement(
    ListFieldContext.Provider,
    { value: scope },
    createElement(
      "div",
      {
        ...rest,
        "data-slot": scope.kind,
        "data-state": scope.open ? "open" : "closed",
        "data-disabled": scope.disabled ? "" : undefined,
        ref: mergedRef,
      },
      children,
      hidden,
    ),
  );
}

export interface InputState {
  readonly open: boolean;
  readonly disabled: boolean;
}

export function FieldInput({
  scope,
  className: classNameProp,
  render,
  ref,
  ...own
}: Omit<ComponentPropsWithoutRef<"input">, "className"> & {
  readonly scope: ListFieldScope;
  readonly className?: ClassName<InputState>;
  readonly render?: ReactElement | ((props: Record<string, unknown>) => ReactNode) | undefined;
  readonly ref?: Ref<HTMLInputElement> | undefined;
}): ReactNode {
  const props = {
    ...scope.inputProps(own),
    className: className(classNameProp, { open: scope.open, disabled: scope.disabled }),
    ref: (node: HTMLInputElement | null) => {
      scope.inputRef.current = node;
      if (scope.anchorRef.current === null || !scope.anchorRef.current.isConnected) scope.anchorRef.current = node;
      assignRef(ref, node);
    },
  };
  if (typeof render === "function") return render(props);
  if (isValidElement(render)) return cloneElement(render as ReactElement<Record<string, unknown>>, props);
  return createElement("input", props);
}

export function FieldLabel({
  scope,
  ...props
}: ComponentPropsWithoutRef<"label"> & { readonly scope: ListFieldScope }): ReactNode {
  return createElement("label", {
    id: scope.ids.label,
    htmlFor: scope.ids.input,
    "data-part": "label",
    "data-slot": `${scope.kind}-label`,
    ...props,
  });
}

export function FieldTrigger({
  scope,
  children,
  onClick,
  onKeyDown,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "children"> & {
  readonly scope: ListFieldScope;
  readonly children?: ReactNode | ((state: { readonly open: boolean; readonly disabled: boolean }) => ReactNode);
}): ReactNode {
  return createElement(
    "button",
    {
      type: "button",
      tabIndex: -1,
      "aria-expanded": scope.open ? "true" : "false",
      "aria-controls": scope.open ? scope.ids.listbox : undefined,
      "data-part": "trigger",
    "data-slot": `${scope.kind}-trigger`,
      "data-state": scope.open ? "open" : "closed",
      disabled: scope.disabled,
      ...rest,
      onClick: (event: MouseEvent<HTMLButtonElement>) => {
        onClick?.(event);
        if (event.defaultPrevented || scope.readOnly) return;
        // A screen reader's tap moves focus into the list, as its own tap would.
        scope.toggleFromTrigger(event, lastPressWasScreenReader());
      },
      onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
        onKeyDown?.(event);
        if (event.defaultPrevented || scope.readOnly) return;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          scope.openFromKey(event.key === "ArrowDown" ? "first" : "last");
          scope.focusInput();
        }
      },
    },
    typeof children === "function" ? children({ open: scope.open, disabled: scope.disabled }) : children,
  );
}

export function FieldClear({
  scope,
  children,
  onClick,
  ...rest
}: ComponentPropsWithoutRef<"button"> & { readonly scope: ListFieldScope }): ReactNode {
  return createElement(
    "button",
    {
      type: "button",
      tabIndex: -1,
      "data-part": "clear",
    "data-slot": `${scope.kind}-clear`,
      disabled: scope.disabled || scope.readOnly,
      ...rest,
      onClick: (event: MouseEvent<HTMLButtonElement>) => {
        onClick?.(event);
        if (!event.defaultPrevented) scope.clear(event);
      },
    },
    children ?? "×",
  );
}

/** Keeps the input's focus through a press inside the popup. */
function keepFocus(event: MouseEvent<HTMLElement>): void {
  if (event.button === 0) event.preventDefault();
}

export function FieldContent({
  scope,
  children,
  keepMounted = false,
  style,
  ...rest
}: ComponentPropsWithoutRef<"div"> & {
  readonly scope: ListFieldScope;
  readonly keepMounted?: boolean | undefined;
}): ReactNode {
  const { open, placement } = scope;
  const node = useRef<HTMLDivElement | null>(null);
  useIsomorphicLayoutEffect(() => {
    const anchor = scope.anchorRef.current ?? scope.inputRef.current;
    if (!open || node.current === null || anchor === null) return;
    const binding = positionElement(anchor, node.current, {
      placement: placement.placement,
      offset: placement.offset,
      ...(placement.alignOffset === undefined ? {} : { alignOffset: placement.alignOffset }),
      ...(placement.padding === undefined ? {} : { padding: placement.padding }),
      ...(placement.boundary === undefined ? {} : { boundary: placement.boundary }),
    } as Parameters<typeof positionElement>[2]);
    return () => binding.destroy();
  }, [open, placement.placement, placement.offset, placement.alignOffset]);
  // A scroll near the end of any list in the content asks for the next page.
  // Scroll does not bubble, so the listener is on the capture phase.
  useIsomorphicLayoutEffect(() => {
    const el = node.current;
    if (!open || el === null) return;
    const onScroll = (event: Event): void => {
      const target = event.target as HTMLElement | null;
      if (target === null || typeof target.scrollHeight !== "number") return;
      if (target.scrollHeight - target.scrollTop - target.clientHeight <= LOAD_MORE_THRESHOLD) scope.requestMore();
    };
    el.addEventListener("scroll", onScroll, true);
    return () => el.removeEventListener("scroll", onScroll, true);
  }, [open, scope.requestMore]);
  if (!open && !keepMounted) return null;
  const content = createElement(
    "div",
    {
      "data-part": scope.kind === "combobox" ? "content" : "popup",
      "data-slot": `${scope.kind}-content`,
      "data-state": open ? "open" : "closed",
      "data-modality": scope.modality,
      hidden: !open,
      ...rest,
      style: { position: "fixed", left: 0, top: 0, ...style },
      ref: (el: HTMLDivElement | null) => {
        node.current = el;
        scope.contentRef.current = el;
      },
      onMouseDown: (event: MouseEvent<HTMLDivElement>) => {
        rest.onMouseDown?.(event);
        keepFocus(event);
      },
      onBlur: (event: FocusEvent<HTMLDivElement>) => {
        rest.onBlur?.(event);
        scope.leaveList(event);
      },
      onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
        rest.onPointerMove?.(event);
        if (event.pointerType !== "touch" && scope.modality !== "pointer") scope.setModality("pointer");
      },
    },
    children ?? createElement(FieldList, { scope }),
  );
  const target = scope.containerElement ?? (typeof document === "undefined" ? undefined : document.body);
  return target === undefined ? content : createPortal(content, target);
}

export interface ListState {
  readonly items: ListData;
  readonly highlightedValue: string | undefined;
}

export function FieldList({
  scope,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly scope: ListFieldScope;
  readonly children?: ReactNode | ((state: ListState) => ReactNode);
}): ReactNode {
  const content =
    typeof children === "function"
      ? children({ items: scope.items, highlightedValue: scope.active })
      : (children ?? createElement(DataItems, { scope, items: scope.items }));
  // The status row at the end while the next page is on its way.
  const loading = scope.loadingMore
    ? createElement(
        "div",
        { "data-part": "loading", "data-slot": `${scope.kind}-loading` },
        scope.loadingMoreLabel,
      )
    : null;
  return createElement(
    "div",
    {
      role: "listbox",
      id: scope.ids.listbox,
      "aria-labelledby": scope.ids.label,
      "aria-multiselectable": scope.multiple ? "true" : undefined,
      "data-part": scope.kind === "combobox" ? "list" : "listbox",
      "data-slot": `${scope.kind}-list`,
      ...(scope.hasIcons ? { "data-has-icons": "" } : {}),
      ...rest,
      ref: (el: HTMLDivElement | null) => {
        scope.listRef.current = el;
      },
    },
    content,
    loading,
  );
}

/** The items a list renders from data when it was given no children. */
function DataItems({ scope, items }: { readonly scope: ListFieldScope; readonly items: ListData }): ReactNode {
  return items.map((entry, index) => {
    if (typeof entry === "string") return createElement(FieldItem, { key: entry, scope, value: entry, children: entry });
    if ("items" in entry && Array.isArray(entry.items)) {
      const label = typeof entry.label === "string" ? entry.label : undefined;
      return createElement(
        FieldGroup,
        { key: label ?? `group-${index}`, scope },
        label === undefined ? null : createElement(FieldGroupLabel, { scope }, label),
        createElement(DataItems, { scope, items: entry.items as ListData }),
      );
    }
    if (!("value" in entry) || typeof entry.value !== "string") {
      return createElement("div", { key: `separator-${index}`, role: "separator", "data-part": "separator", "data-slot": `${scope.kind}-separator` });
    }
    const label = entry.label ?? entry.value;
    return createElement(FieldItem, {
      key: entry.value,
      scope,
      value: entry.value,
      label,
      disabled: entry.disabled === true,
      keywords: entry["keywords"] as readonly string[] | undefined,
      children: label,
    });
  });
}

export interface ItemState {
  readonly selected: boolean;
  readonly highlighted: boolean;
  readonly disabled: boolean;
  readonly maxReached: boolean;
}

/** Registers a row with the field, so it counts, names its value and can be highlighted. */
function useRow(
  scope: ListFieldScope,
  key: string,
  label: string,
  disabled: boolean,
  visible: boolean,
  icon?: ReactNode,
): void {
  const group = useContext(GroupContext)?.id;
  const { register } = scope;
  useIsomorphicLayoutEffect(
    () => register(key, { label, disabled, visible, group, icon }),
    // The icon is markup, new on every render, so it is kept out of the deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [register, key, label, disabled, visible, group],
  );
}

function rowProps(
  scope: ListFieldScope,
  key: string,
  disabled: boolean,
  onPress: (event: MouseEvent<HTMLElement>) => void,
): Record<string, unknown> {
  return {
    role: "option",
    id: scope.optionId(key),
    tabIndex: -1,
    "data-key": key,
    "data-highlighted": scope.active === key ? "" : undefined,
    "aria-disabled": disabled ? "true" : undefined,
    "data-disabled": disabled ? "" : undefined,
    onPointerMove: () => {
      if (!disabled && scope.active !== key) scope.setActive(key, "pointer");
    },
    onClick: (event: MouseEvent<HTMLElement>) => {
      if (!disabled) onPress(event);
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      // An option a screen reader moved focus to presses on Enter, like a button.
      if (event.key === "Enter" && event.target === event.currentTarget) {
        event.preventDefault();
        event.currentTarget.click();
        return;
      }
      scope.onOptionKeyDown(event);
    },
  };
}

export function FieldItem({
  scope,
  value,
  label: labelProp,
  keywords,
  disabled = false,
  render,
  onSelect,
  onClick,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "onSelect" | "children"> & {
  readonly scope: ListFieldScope;
  readonly value: string;
  readonly label?: string | undefined;
  readonly keywords?: readonly string[] | undefined;
  readonly disabled?: boolean | undefined;
  readonly render?: ReactElement | ((props: Record<string, unknown>, state: ItemState) => ReactNode) | undefined;
  readonly onSelect?: ((value: string) => void) | undefined;
  readonly children?: ReactNode | ((state: ItemState) => ReactNode);
}): ReactNode {
  const label = labelProp ?? (typeof children === "function" ? value : nodeText(children) || value);
  const visible = scope.matches({ value, label, keywords }, scope.query);
  const selected = scope.kind === "combobox" && scope.values.includes(value);
  const maxReached =
    scope.multiple && scope.maxSelected !== undefined && !selected && scope.values.length >= scope.maxSelected;
  const isDisabled = disabled || maxReached;
  const icon = typeof children === "function" ? undefined : iconNode(children);
  useRow(scope, value, label, isDisabled, visible, icon);
  const item = useMemo(() => ({ label, selected }), [label, selected]);
  if (!visible) return null;
  const state: ItemState = { selected, highlighted: scope.active === value, disabled: isDisabled, maxReached };
  const props: Record<string, unknown> = {
    ...rowProps(scope, value, isDisabled, (event) => {
      onClick?.(event as MouseEvent<HTMLDivElement>);
      if (event.defaultPrevented) return;
      scope.choose(value, event);
      onSelect?.(value);
    }),
    "data-part": "option",
    "data-slot": `${scope.kind}-item`,
    "data-value": value,
    ...(icon === undefined ? {} : { "data-has-icon": "" }),
    ...(scope.kind === "combobox" ? { "aria-selected": selected ? "true" : "false" } : {}),
    "data-selected": selected ? "" : undefined,
    ...rest,
  };
  const body = typeof children === "function" ? children(state) : children;
  let rendered: ReactNode;
  if (typeof render === "function") rendered = render(props, state);
  else if (isValidElement(render)) rendered = cloneElement(render as ReactElement<Record<string, unknown>>, props, body);
  else rendered = createElement("div", props, body);
  return createElement(ItemContext.Provider, { value: item }, rendered);
}

export function FieldCreate({
  scope,
  minLength = 1,
  onCreate,
  onClick,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly scope: ListFieldScope;
  readonly minLength?: number | undefined;
  readonly onCreate?: ((query: string) => unknown) | undefined;
  readonly children?:
    | ReactNode
    | ((state: { readonly query: string; readonly pending: boolean; readonly error: unknown }) => ReactNode);
}): ReactNode {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(undefined);
  const text = scope.createText;
  const visible = text.length >= Math.max(1, minLength);
  const label = `Create “${text}”`;
  useRow(scope, CREATE_KEY, label, pending, visible);
  if (!visible) return null;
  const press = (event: MouseEvent<HTMLElement>): void => {
    onClick?.(event as MouseEvent<HTMLDivElement>);
    if (event.defaultPrevented || pending) return;
    let result: unknown;
    try {
      result = onCreate?.(text);
    } catch (thrown) {
      setError(thrown);
      return;
    }
    if (result !== null && typeof result === "object" && typeof (result as Promise<unknown>).then === "function") {
      setPending(true);
      setError(undefined);
      (result as Promise<unknown>).then(
        () => {
          setPending(false);
          scope.finishCreate();
        },
        (thrown: unknown) => {
          setPending(false);
          setError(thrown);
        },
      );
      return;
    }
    scope.finishCreate();
  };
  return createElement(
    "div",
    {
      ...rowProps(scope, CREATE_KEY, pending, press),
      "aria-selected": "false",
      "aria-busy": pending ? "true" : undefined,
      "data-pending": pending ? "" : undefined,
      "data-part": "create",
    "data-slot": `${scope.kind}-create`,
      ...rest,
    },
    typeof children === "function" ? children({ query: text, pending, error }) : (children ?? label),
  );
}

export function FieldSelectAll({
  scope,
  children,
  onClick,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly scope: ListFieldScope;
  readonly children?: ReactNode | ((state: { readonly checked: boolean; readonly indeterminate: boolean }) => ReactNode);
}): ReactNode {
  // A select-all row inside a group covers that group alone.
  const group = useContext(GroupContext)?.id;
  const key = selectAllKey(group);
  const { checked, indeterminate } = scope.selectAllState(group);
  const body = typeof children === "function" ? children({ checked, indeterminate }) : (children ?? "Select all");
  useRow(scope, key, nodeText(body) || "Select all", false, scope.multiple);
  return createElement(
    "div",
    {
      ...rowProps(scope, key, false, (event) => {
        onClick?.(event as MouseEvent<HTMLDivElement>);
        if (!event.defaultPrevented) scope.selectAll(event, group);
      }),
      "aria-selected": checked ? "true" : "false",
      // The row is a checkbox over the rows it covers, so it reports all,
      // some or none the way a tri-state checkbox does.
      "aria-checked": indeterminate ? "mixed" : checked ? "true" : "false",
      "data-part": "select-all",
      "data-slot": `${scope.kind}-select-all`,
      "data-state": checked ? "checked" : indeterminate ? "indeterminate" : "unchecked",
      ...(checked ? { "data-checked": "" } : {}),
      ...(indeterminate ? { "data-indeterminate": "" } : {}),
      ...rest,
    },
    body,
  );
}

export function FieldGroup({
  scope,
  label,
  children,
  ...rest
}: ComponentPropsWithoutRef<"div"> & { readonly scope: ListFieldScope; readonly label?: string | undefined }): ReactNode {
  const id = useId();
  const group = useMemo(() => ({ id, labelId: `${id}-label` }), [id]);
  return createElement(
    GroupContext.Provider,
    { value: group },
    createElement(
      "div",
      {
        role: "group",
        ...(label === undefined ? { "aria-labelledby": group.labelId } : { "aria-label": label }),
        "data-part": "group",
    "data-slot": `${scope.kind}-group`,
        hidden: !scope.groupVisible(id),
        ...rest,
      },
      children,
    ),
  );
}

export function FieldGroupLabel({
  scope,
  ...props
}: ComponentPropsWithoutRef<"div"> & { readonly scope: ListFieldScope }): ReactNode {
  const group = useContext(GroupContext);
  return createElement("div", { id: group?.labelId, "data-part": "label", "data-scope": "group", "data-slot": `${scope.kind}-group-label`, ...props });
}

export interface ListStatusState {
  readonly status: string;
  readonly loading: boolean;
  readonly count: number;
  readonly query: string;
  readonly empty: boolean;
}

function statusState(scope: ListFieldScope): ListStatusState {
  return {
    status: scope.status,
    loading: scope.status === "loading",
    count: scope.count,
    query: scope.query,
    empty: scope.count === 0,
  };
}

export function FieldEmpty({
  scope,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly scope: ListFieldScope;
  readonly children?: ReactNode | ((state: ListStatusState) => ReactNode);
}): ReactNode {
  const state = statusState(scope);
  const content = typeof children === "function" ? children(state) : state.empty && !state.loading ? children : null;
  if (content === null || content === undefined || content === false) return null;
  // While the list is open, a text empty part is a live region, so it says itself and
  // the count is not announced for it.
  const live = scope.open && typeof content === "string" && content !== "";
  return createElement(
    "div",
    {
      "data-part": "empty",
      "data-slot": `${scope.kind}-empty`,
      ...(live ? { role: "status", "aria-live": "polite", "aria-atomic": "true" } : {}),
      ...rest,
    },
    content,
  );
}

export function FieldStatus({
  scope,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly scope: ListFieldScope;
  readonly children?: ReactNode | ((state: ListStatusState) => ReactNode);
}): ReactNode {
  // A status part says what the list is doing, so the count is not announced as well.
  useIsomorphicLayoutEffect(() => scope.registerStatus(), []);
  return createElement(
    "div",
    { role: "status", "aria-live": "polite", "aria-atomic": "true", "data-part": "status",
    "data-slot": `${scope.kind}-status`, ...rest },
    typeof children === "function" ? children(statusState(scope)) : children,
  );
}

export function FieldItemText({
  scope,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"span">, "children"> & {
  readonly scope: ListFieldScope | null;
  readonly children?:
    | ReactNode
    | ((state: { readonly segments: readonly { readonly text: string; readonly match: boolean }[] }) => ReactNode);
}): ReactNode {
  const item = useContext(ItemContext);
  const label = item?.label ?? "";
  const query = scope?.query ?? "";
  const marked = itemTextToMark(children, label);
  const segments = buildMatchSegments(marked ?? label, query);
  const content =
    typeof children === "function"
      ? children({ segments })
      : marked !== undefined && query.trim() !== ""
        ? markSegments(segments)
        : (children ?? label);
  return createElement("span", { "data-part": "label", "data-slot": `${scope?.kind ?? "combobox"}-item-text`, ...rest }, content);
}

export function FieldItemIndicator({
  render,
  keepMounted = false,
  children,
  ...rest
}: ComponentPropsWithoutRef<"span"> & {
  readonly keepMounted?: boolean | undefined;
  readonly render?:
    | ((props: Record<string, unknown>, state: { readonly selected: boolean }) => ReactNode)
    | undefined;
}): ReactNode {
  const selected = useContext(ItemContext)?.selected === true;
  const props = {
    "aria-hidden": "true",
    "data-part": "indicator",
    "data-slot": "combobox-item-indicator",
    ...(selected ? { "data-selected": "" } : {}),
    ...rest,
  };
  if (render !== undefined) return render(props, { selected });
  if (!selected && !keepMounted) return null;
  return createElement("span", { ...props, ...(selected ? {} : { hidden: true }) }, children);
}

export interface ValueState {
  readonly value: string | readonly string[] | undefined;
  readonly values: readonly string[];
  readonly label: string;
  readonly labels: readonly string[];
  readonly placeholder: boolean;
}

export function FieldValue({
  scope,
  placeholder,
  maxLabels,
  getMoreLabel,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"span">, "children"> & {
  readonly scope: ListFieldScope | null;
  readonly placeholder?: string | undefined;
  readonly maxLabels?: number | undefined;
  readonly getMoreLabel?: ((count: number) => string) | undefined;
  readonly children?: ReactNode | ((state: ValueState) => ReactNode);
}): ReactNode {
  const values = scope?.values ?? [];
  const labels = values.map((v) => scope?.labelFor(v) ?? v);
  const label = comboboxValueText(labels, maxLabels, getMoreLabel);
  const state: ValueState = {
    value: scope?.multiple ? values : values[0],
    values,
    label,
    labels,
    placeholder: values.length === 0,
  };
  const content =
    typeof children === "function" ? children(state) : (children ?? (values.length > 0 ? label : placeholder));
  return createElement("span", { "data-part": "value", "data-slot": "combobox-value", ...rest }, content);
}

/** The chips of one row that are not hidden, in order. */
function visibleChips(row: HTMLElement | null): HTMLElement[] {
  if (row === null) return [];
  return [...row.querySelectorAll<HTMLElement>('[data-slot="combobox-chip"]')].filter((chip) => !chip.hidden);
}

/**
 * Hides the chips that do not fit on the row's one line, with the overflow
 * part's count standing in for them. Every chip is shown while the row is
 * measured, and the hidden flags are written once, so nothing is painted in
 * between. Without an overflow part, or with one the host counts for itself, no
 * chip is hidden.
 */
function fitChips(row: HTMLElement, input: HTMLElement | null): number {
  const chips = [...row.querySelectorAll<HTMLElement>('[data-slot="combobox-chip"]')];
  const overflow = row.querySelector<HTMLElement>('[data-part="chips-overflow"]:not([data-count])');
  for (const chip of chips) chip.hidden = false;
  if (overflow === null) return 0;
  overflow.hidden = false;
  const style = getComputedStyle(row);
  const available = row.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
  const gap = parseFloat(style.columnGap) || 0;
  // The input keeps the minimum width its styles give it.
  const reserve = input === null ? 0 : (parseFloat(getComputedStyle(input).minWidth) || 0) + gap;
  const outer = (node: HTMLElement): number => {
    const s = getComputedStyle(node);
    return node.getBoundingClientRect().width + (parseFloat(s.marginLeft) || 0) + (parseFloat(s.marginRight) || 0);
  };
  // Each chip brings the gap before it; the first has none.
  const widths = chips.map((chip, index) => outer(chip) + (index === 0 ? 0 : gap));
  const total = widths.reduce((sum, width) => sum + width, 0);
  let shown = chips.length;
  if (total + reserve > available) {
    const countWidth = outer(overflow) + gap;
    shown = 0;
    let used = 0;
    while (shown < chips.length && used + widths[shown]! + countWidth + reserve <= available) {
      used += widths[shown]!;
      shown += 1;
    }
  }
  chips.forEach((chip, index) => {
    chip.hidden = index >= shown;
  });
  overflow.hidden = shown === chips.length;
  return chips.length - shown;
}

export function FieldChips({
  scope,
  children,
  ...props
}: ComponentPropsWithoutRef<"div"> & { readonly scope: ListFieldScope | null }): ReactNode {
  const row = useRef<HTMLDivElement | null>(null);
  const [hidden, setHidden] = useState(0);
  // Read after every render, in a layout effect, and again when the row resizes.
  const fit = useRef<() => void>(() => {});
  fit.current = () => {
    if (row.current !== null) setHidden(fitChips(row.current, scope?.inputRef.current ?? null));
  };
  useIsomorphicLayoutEffect(() => fit.current());
  useEffect(() => {
    if (row.current === null || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => fit.current());
    observer.observe(row.current);
    return () => observer.disconnect();
  }, []);
  return createElement(
    ChipsHiddenContext.Provider,
    { value: hidden },
    createElement(
      "div",
      {
        role: "toolbar",
        "aria-labelledby": scope?.ids.label,
        "data-part": "chips",
        "data-slot": "combobox-chips",
        ...props,
        ref: (el: HTMLDivElement | null) => {
          row.current = el;
          if (scope !== null && el !== null) scope.anchorRef.current = el;
        },
      },
      children,
    ),
  );
}

/** How many chips the row hides to fit its line. */
export function useChipsHidden(): number {
  return useContext(ChipsHiddenContext);
}

export function FieldChip({
  scope,
  value,
  children,
  onKeyDown,
  ...rest
}: ComponentPropsWithoutRef<"span"> & {
  readonly scope: ListFieldScope | null;
  readonly value?: string | undefined;
}): ReactNode {
  const chip = useMemo(() => (value === undefined ? null : { value }), [value]);
  return createElement(
    ChipContext.Provider,
    { value: chip },
    createElement(
      "span",
      {
        tabIndex: -1,
        "data-part": "chip",
        "data-slot": "combobox-chip",
        ...rest,
        onKeyDown: (event: KeyboardEvent<HTMLSpanElement>) => {
          onKeyDown?.(event);
          if (event.defaultPrevented || scope === null || event.target !== event.currentTarget) return;
          const chips = visibleChips(scope.rootRef.current);
          const at = chips.indexOf(event.currentTarget);
          if (event.key === "ArrowLeft") {
            event.preventDefault();
            chips[Math.max(0, at - 1)]?.focus();
          } else if (event.key === "ArrowRight") {
            event.preventDefault();
            const next = chips[at + 1];
            if (next === undefined) scope.focusInput();
            else next.focus();
          } else if (event.key === "Escape") {
            event.preventDefault();
            scope.focusInput();
          } else if ((event.key === "Backspace" || event.key === "Delete") && value !== undefined) {
            event.preventDefault();
            const neighbour = chips[at - 1] ?? chips[at + 1];
            scope.remove(value, event);
            if (neighbour === undefined) scope.focusInput();
            else neighbour.focus();
          }
        },
      },
      children,
    ),
  );
}

export function FieldChipRemove({
  scope,
  children,
  onClick,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "type"> & { readonly scope: ListFieldScope | null }): ReactNode {
  const chip = useContext(ChipContext);
  return createElement(
    "button",
    {
      type: "button",
      tabIndex: -1,
      "data-part": "chip-remove",
      "data-slot": "combobox-chip-remove",
      disabled: scope?.disabled || scope?.readOnly,
      ...rest,
      onClick: (event: MouseEvent<HTMLButtonElement>) => {
        onClick?.(event);
        if (!event.defaultPrevented && chip !== null) scope?.remove(chip.value, event);
      },
    },
    children ?? "×",
  );
}

