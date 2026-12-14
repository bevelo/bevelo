// A mention menu on the headless kernel: the match, the rows and the insertion,
// with no element of its own.
//
// Everything derives from the field: every input, caret move and focus re-reads
// the text before the caret, so the menu cannot stay open over a word that has
// been deleted. That derivation is this primitive's state machine. What it owns:
//
// - **The match.** `findMentionMatch`, `replaceMention`, `defaultMentionInsert`
//   and `defaultMentionFilter` live in ./mention-menu-logic and are imported,
//   so every caller agrees about a word boundary, a range or the default
//   insertion.
// - **The open value and its report.** A successful derivation opens, and an
//   empty one closes; `onOpenChange` fires once per real transition. Escape
//   records the trigger's start as dismissed and shifts that offset through later
//   edits, so typing on inside a declined word stays closed while deleting the
//   trigger reopens it.
// - **The active row.** The listbox option model (./listbox-logic) decides
//   which rows a query leaves, where a step goes and which row is disabled, exactly
//   as select and combobox do. The highlight is the item's id, so a filter that
//   reorders nothing but hides rows keeps it.
// - **The insertion.** `choose()` replaces the match, reports the text, the range
//   and the caret through `onSelect`, and bumps `commitToken` so the adapter writes
//   the field value and the caret in one commit.
// - **The markup contract.** root, input (a combobox), panel (a listbox), list,
//   item rows with their icon/label/hint, group wrappers and their labels, the
//   rule between groups, the empty row and the polite status region.
//
// What it does not own, because the kernel has no element: writing
// the field's value, measuring the caret, the anchor, the position binding, the
// portal and the dismissal layer. The adapters do those on the nodes they render:
// `typeText`/`syncCaret`/`hostText` carry the field's text and caret in, and
// `commitToken`/`focusToken` carry the write and the focus back out. That split is
// why `text` is *live* state rather than a mirror of the controlled prop: the
// field is what the user is editing, and the prop is applied by the adapter when
// it changes.
//
// Option ids are derived from the position in the host's array, not from the
// visible order, so a filtering query keeps an option's id stable. The seed comes
// from the adapter (`idSeed`) so a server render and hydration agree.
//
// @stable

import { inputCaretEnd, inputKey, inputValue, preventInputDefault } from "../kernel/input";
import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import type { AttrValue } from "../description";
import { bindMentionMenuInput, bindMentionMenuPanel } from "../bindings/list-popup-behavior";
import { generateId } from "../id";
import {
  defaultMentionFilter,
  defaultMentionInsert,
  findMentionMatch,
  replaceMention,
} from "./mention-menu-logic";
import type {
  MentionField,
  MentionFilter,
  MentionItem,
  MentionMatch,
  MentionSelection,
} from "./mention-menu-logic";
import {
  firstEnabled,
  groupOptionSections,
  indexOptions,
  lastEnabled,
  moveEnabled,
  optionDomId,
  resolveActive,
} from "./listbox-logic";
import type { IndexedOption, ListboxOption, OptionSection } from "./listbox-logic";

export type {
  MentionEdit,
  MentionField,
  MentionFilter,
  MentionItem,
  MentionMatch,
  MentionRange,
  MentionSelection,
} from "./mention-menu-logic";
export {
  defaultMentionFilter,
  defaultMentionInsert,
  findMentionMatch,
  MENTION_FIELDS,
  replaceMention,
} from "./mention-menu-logic";

/** One visible suggestion and its position in the host's array. The position is
 * what keeps an option's DOM id stable while a query filters the rows. */
export interface PrimitiveMentionMenuEntry {
  readonly item: MentionItem;
  readonly index: number;
}

type MentionEntry = PrimitiveMentionMenuEntry;

export type PrimitiveMentionMenuOptions = {
  /** The host's text. A present value makes the field controlled. */
  text?: string;
  /** The text before a host controls it. */
  defaultText?: string;
  /** Reports the field's text after every change, its own insertion included. */
  onTextChange?: (text: string) => void;
  /** What starts a match: "@", "/", or several characters like "[[". An empty
   * trigger, or one containing whitespace, never matches. */
  trigger?: string;
  /** The suggestions, in the order the host wants them. */
  items?: readonly MentionItem[];
  /** Reports a chosen item, the text after the insertion and the range it
   * replaced. */
  onSelect?: (selection: MentionSelection) => void;
  /** Decides which items the typed query keeps; the default matches a label or
   * keyword substring. */
  filter?: MentionFilter;
  /** What replaces the trigger and query. Defaults to the trigger, the label
   * and a space. */
  insert?: (item: MentionItem, match: MentionMatch) => string;
  /** Reports whether the panel is open. */
  onOpenChange?: (open: boolean) => void;
  /** Disables typing, opening and selection. */
  disabled?: boolean;
  /** The field's accessible name, and the panel's. */
  label?: string;
  /** Placeholder text for the field. */
  placeholder?: string;
  /** The control the host types into. `input` is one line; `textarea` takes a
   * newline and a vertical resize. The adapter overrides the part's tag. */
  field?: MentionField;
  /** Text for a polite live region inside the panel. */
  status?: string;
  /** Id prefix for the field, the listbox and the option ids. */
  id?: string;
  /**
   * A stable seed for the generated id, supplied by an adapter that can make one
   * that agrees across a server render and hydration. Never written to the DOM.
   */
  idSeed?: string;
};

export type PrimitiveMentionMenuState = {
  /** The panel is open. A disabled menu is closed in the markup whatever this
   * says; `api.isOpen()` is the answer that folds the two. */
  open: boolean;
  /** The text the field shows: the live value the adapter reported. */
  text: string;
  match: MentionMatch | null;
  /** The highlighted item's id. */
  active: string | undefined;
  /** The trigger offset the user dismissed with Escape; null when none. */
  dismissed: number | null;
  /** The last caret the adapter reported. `api.open()` derives from it. */
  caret: number;
  /** Bumped when the adapter must write `text` and `caret` into the field. */
  commitToken: number;
  /** Bumped when the adapter must focus the field. */
  focusToken: number;
  /** The id this instance's ids are built from when the host gave none. */
  autoId: string;
};

export type PrimitiveMentionMenuApi = {
  /** The text the field shows right now. */
  text(): string;
  isOpen(): boolean;
  /** Re-derives from the last reported text and caret, which is what a host's
   * own button is for. */
  open(): void;
  close(): void;
  /** The id of the suggestion the keyboard would accept, when one is highlighted. */
  activeItem(): string | undefined;
  /** Asks the adapter to focus the field. */
  focus(): void;
  /** Applies typed text: reports it, shifts the dismissal and re-derives. */
  typeText(text: string, caret: number): void;
  /** Applies a caret move without a text change. */
  syncCaret(text: string, caret: number): void;
  /** Applies the controlled text prop, without reporting it as a user edit. */
  hostText(text: string, caret: number): void;
  /** Chooses a suggestion through the same path a press takes. */
  choose(id: string): void;
  /** Escape: closes and remembers that this occurrence was declined. */
  dismiss(): void;
  /** Moves the highlight one enabled row. */
  moveActive(step: 1 | -1): void;
  /** Moves the highlight to the first or the last enabled row. */
  edgeActive(last: boolean): void;
  /** Closes when the host disabled the field, reporting it once. */
  syncDisabled(): void;
  /** The visible rows, in render order. */
  visible(): IndexedOption[];
  /** The visible rows with the host's own item and array position. */
  entries(): readonly PrimitiveMentionMenuEntry[];
  /** The visible rows bucketed into their groups. */
  sections(): OptionSection[];
  match(): MentionMatch | null;
  instanceId(): string;
  listboxId(): string;
  optionId(index: number): string;
};


function identifierOf(
  state: PrimitiveMentionMenuState,
  options: PrimitiveMentionMenuOptions,
): string {
  const host = options.id;
  return host !== undefined && host !== "" ? host : state.autoId;
}

function listboxIdOf(
  state: PrimitiveMentionMenuState,
  options: PrimitiveMentionMenuOptions,
): string {
  return identifierOf(state, options) + "-listbox";
}

/** The open value in effect: a disabled menu is never live. */
function liveOf(
  state: PrimitiveMentionMenuState,
  options: PrimitiveMentionMenuOptions,
): boolean {
  return options.disabled !== true && state.open;
}

let cachedMentionItems: readonly MentionItem[] | undefined;
let cachedMentionQuery: string | undefined;
let cachedMentionFilter: PrimitiveMentionMenuOptions["filter"] | undefined;
let cachedMentionVisible: MentionEntry[] | undefined;

/** The rows a query leaves. An empty query is the whole list and never asks the
 * filter, which is what a menu with nothing typed after the trigger shows. */
function visibleOf(
  state: PrimitiveMentionMenuState,
  options: PrimitiveMentionMenuOptions,
): MentionEntry[] {
  const items = options.items ?? [];
  const query = state.match?.query ?? "";
  const filter = options.filter;
  if (
    cachedMentionVisible !== undefined &&
    cachedMentionItems === items &&
    cachedMentionQuery === query &&
    cachedMentionFilter === filter
  ) {
    return cachedMentionVisible;
  }
  const predicate = filter ?? defaultMentionFilter;
  const entries: MentionEntry[] = [];
  items.forEach((item, index) => {
    if (query !== "" && !predicate(item, query)) {
      return;
    }
    entries.push({ item, index });
  });
  cachedMentionItems = items;
  cachedMentionQuery = query;
  cachedMentionFilter = filter;
  cachedMentionVisible = entries;
  return entries;
}

/** The visible rows as the listbox engine's options. The engine's index is the
 * row's position among the visible entries. */
function navOf(entries: readonly MentionEntry[]): IndexedOption[] {
  return indexOptions(
    entries.map((entry): ListboxOption => {
      const option: ListboxOption = {
        value: entry.item.id,
        label: entry.item.label,
        disabled: entry.item.disabled === true,
      };
      return entry.item.group === undefined ? option : { ...option, group: entry.item.group };
    }),
  );
}

function sectionsOf(
  state: PrimitiveMentionMenuState,
  options: PrimitiveMentionMenuOptions,
): OptionSection[] {
  return groupOptionSections(navOf(visibleOf(state, options)));
}

function activeEntryOf(
  state: PrimitiveMentionMenuState,
  options: PrimitiveMentionMenuOptions,
): MentionEntry | undefined {
  const entries = visibleOf(state, options);
  const position = resolveActive(navOf(entries), state.active);
  return position === undefined ? undefined : entries[position];
}

/** The range of text an edit replaced, from the text before and after it. */
function editRange(before: string, after: string): { start: number; end: number } {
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

/** Where a dismissed trigger starts after an edit, or null when the edit touched
 * the trigger itself. */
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

/** The item the keyboard would accept, or undefined. */
function activeItemOf(
  state: PrimitiveMentionMenuState,
  options: PrimitiveMentionMenuOptions,
): MentionItem | undefined {
  const entries = visibleOf(state, options);
  const position = resolveActive(navOf(entries), state.active);
  return position === undefined ? undefined : entries[position]?.item;
}

function entryAt(
  state: PrimitiveMentionMenuState,
  options: PrimitiveMentionMenuOptions,
  index: number | undefined,
): MentionEntry | undefined {
  if (index === undefined) {
    return undefined;
  }
  return visibleOf(state, options)[index];
}

function sectionAt(
  state: PrimitiveMentionMenuState,
  options: PrimitiveMentionMenuOptions,
  index: number | undefined,
): OptionSection | undefined {
  return index === undefined ? undefined : sectionsOf(state, options)[index];
}

function panelLabel(label: string): string {
  return label === "" ? "Suggestions" : label + " suggestions";
}

/** The attributes every row shares; live highlight attrs come from `slot.live`. */
function rowAttributes(entry: MentionEntry): Record<string, AttrValue> {
  const item = entry.item;
  const itemDisabled = item.disabled === true;
  return {
    role: "option",
    "aria-disabled": itemDisabled ? "true" : undefined,
    "data-value": item.id,
    "data-part": "item",
    "data-slot": "trigger-menu-item",
    "data-disabled": itemDisabled ? "" : undefined,
  };
}

export const mentionMenuPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveMentionMenuOptions,
  PrimitiveMentionMenuState,
  PrimitiveMentionMenuApi
>({
  name: "mention-menu",
  defaults: {
    defaultText: "",
    trigger: "@",
    items: [],
    disabled: false,
    label: "",
    placeholder: "",
    field: "textarea",
    status: "",
    id: "",
  },
  options: {
    text: "string",
    defaultText: "string",
    onTextChange: "callback",
    trigger: "string",
    items: "value",
    onSelect: "callback",
    filter: "callback",
    insert: "callback",
    onOpenChange: "callback",
    disabled: "boolean",
    label: "string",
    placeholder: "string",
    field: "string",
    status: "string",
    id: "id",
    idSeed: "id",
  },
  live: ["active"],
  state: (options) => ({
    open: false,
    text: options.text ?? options.defaultText ?? "",
    match: null,
    active: undefined,
    dismissed: null,
    caret: 0,
    commitToken: 0,
    focusToken: 0,
    autoId:
      options.id !== undefined && options.id !== "" ? "" : generateId("mention-menu", options.idSeed),
  }),
  api: ({ get, set, options, emit }) => {
    const live = (): boolean => liveOf(get(), options());

    /** Opens or closes to agree with `next`, reporting a real transition once. */
    const settleOpen = (next: boolean): void => {
      const was = get().open;
      if (was === next) {
        return;
      }
      set({ open: next });
      emit("onOpenChange", next);
    };

    /**
     * The one place the open state is decided from the field: a successful
     * derivation opens, an empty one closes. `structural` says the match's range
     * changed, which is a different list and therefore restarts the highlight at
     * its first enabled row.
     */
    const derive = (text: string, caret: number): void => {
      const p = options();
      if (p.disabled === true) {
        set({ text, caret, match: null, active: undefined });
        settleOpen(false);
        return;
      }
      const found = findMentionMatch(text, caret, p.trigger ?? "@");
      const next = found !== null && get().dismissed !== found.start ? found : null;
      const previous = get().match;
      const same =
        previous !== null &&
        next !== null &&
        previous.start === next.start &&
        previous.end === next.end;
      if (next === null) {
        set({ text, caret, match: null, active: undefined });
        settleOpen(false);
        return;
      }
      if (same) {
        set({ text, caret });
        settleOpen(true);
        return;
      }
      // A different query is a different list, so the keyboard starts at its
      // first enabled row again.
      const entries: MentionEntry[] = [];
      const filter = p.filter ?? defaultMentionFilter;
      const query = next.query;
      (p.items ?? []).forEach((item, index) => {
        if (query !== "" && !filter(item, query)) {
          return;
        }
        entries.push({ item, index });
      });
      const position = firstEnabled(navOf(entries));
      set({
        text,
        caret,
        match: next,
        active: position === undefined ? undefined : entries[position]?.item.id,
      });
      settleOpen(true);
    };

    const chooseItem = (item: MentionItem): void => {
      const p = options();
      const found = get().match;
      if (p.disabled === true || item.disabled === true || found === null) {
        return;
      }
      const insertion = (p.insert ?? defaultMentionInsert)(item, found);
      const edit = replaceMention(get().text, found, insertion);
      const wasOpen = get().open;
      set({
        text: edit.text,
        match: null,
        active: undefined,
        dismissed: null,
        open: false,
        caret: edit.caret,
        commitToken: get().commitToken + 1,
        focusToken: get().focusToken + 1,
      });
      if (wasOpen) {
        emit("onOpenChange", false);
      }
      // The text first, then the choice: a host that writes the text back before
      // reading the selection sees a field that already holds the insertion.
      emit("onTextChange", edit.text);
      emit("onSelect", {
        item,
        text: edit.text,
        range: edit.range,
        caret: edit.caret,
      });
    };

    return {
      text() {
        return get().text;
      },
      isOpen() {
        return live();
      },
      open() {
        const state = get();
        if (options().disabled === true) {
          return;
        }
        derive(state.text, state.caret);
      },
      close() {
        set({ active: undefined });
        settleOpen(false);
      },
      activeItem() {
        const state = get();
        return live() ? activeItemOf(state, options())?.id : undefined;
      },
      focus() {
        set({ focusToken: get().focusToken + 1 });
      },
      typeText(text, caret) {
        const p = options();
        if (p.disabled === true) {
          return;
        }
        const before = get().text;
        set({
          dismissed: shiftDismissal(get().dismissed, before, text, (p.trigger ?? "@").length),
        });
        emit("onTextChange", text);
        derive(text, caret);
      },
      syncCaret(text, caret) {
        const p = options();
        if (p.disabled === true) {
          set({ text, caret });
          return;
        }
        derive(text, caret);
      },
      hostText(text, caret) {
        // A host write is not a user edit: it is not reported back through
        // onTextChange, and it moves the dismissal with the text.
        const p = options();
        const before = get().text;
        set({
          dismissed: shiftDismissal(get().dismissed, before, text, (p.trigger ?? "@").length),
        });
        derive(text, caret);
      },
      choose(id) {
        const item = (options().items ?? []).find((candidate) => candidate.id === id);
        if (item !== undefined) {
          chooseItem(item);
        }
      },
      dismiss() {
        const found = get().match;
        set({
          match: null,
          active: undefined,
          dismissed: found?.start ?? null,
        });
        settleOpen(false);
      },
      moveActive(step) {
        const state = get();
        const entries = visibleOf(state, options());
        const rows = navOf(entries);
        const position = moveEnabled(rows, resolveActive(rows, state.active), step);
        const entry = position === undefined ? undefined : entries[position];
        if (entry !== undefined) {
          set({ active: entry.item.id });
        }
      },
      edgeActive(last) {
        const state = get();
        const entries = visibleOf(state, options());
        const rows = navOf(entries);
        const position = last ? lastEnabled(rows) : firstEnabled(rows);
        const entry = position === undefined ? undefined : entries[position];
        if (entry !== undefined) {
          set({ active: entry.item.id });
        }
      },
      syncDisabled() {
        const state = get();
        if (options().disabled === true && (state.open || state.match !== null)) {
          set({ match: null, active: undefined });
          settleOpen(false);
        }
      },
      visible() {
        return navOf(visibleOf(get(), options()));
      },
      entries() {
        return visibleOf(get(), options());
      },
      sections() {
        return sectionsOf(get(), options());
      },
      match() {
        return get().match;
      },
      instanceId() {
        return identifierOf(get(), options());
      },
      listboxId() {
        return listboxIdOf(get(), options());
      },
      optionId(index) {
        return optionDomId(identifierOf(get(), options()), index);
      },
    };
  },
  slots: (state, options): Record<
    string,
    SlotDefinition<PrimitiveMentionMenuOptions, PrimitiveMentionMenuState, PrimitiveMentionMenuApi>
  > => {
    const live = liveOf(state, options);
    const identifier = identifierOf(state, options);
    const listboxId = listboxIdOf(state, options);
    const trigger = options.trigger ?? "@";
    const entries = visibleOf(state, options);
    const sections = groupOptionSections(navOf(entries));

    return {
      root: {
        tag: "div",
        state: () => ({
          open: live,
          disabled: options.disabled === true,
          text: state.text,
          trigger,
          match: state.match,
        }),
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "root",
          "data-slot": "mention-menu",
          "data-state": live ? "open" : "closed",
          "data-disabled": options.disabled === true ? "" : undefined,
          "data-trigger": trigger === "" ? undefined : trigger,
        }),
      },
      // The field's tag is `field`'s answer, which a static slot cannot vary; the
      // adapter passes the tag it needs (`input` or `textarea`). The default is the
      // component's default.
      input: {
        tag: "textarea",
        role: "combobox",
        state: () => ({
          open: live,
          text: state.text,
          disabled: options.disabled === true,
          field: options.field ?? "textarea",
          active: state.active,
        }),
        attrs: (): Record<string, AttrValue> => ({
          // The initial text is rendered so a server render paints it; a
          // textarea's value is a property, so the adapter writes it again on
          // mount and after a controlled change.
          value: state.text,
          type: (options.field ?? "textarea") === "input" ? "text" : undefined,
          role: "combobox",
          id: identifier,
          placeholder: (options.placeholder ?? "") === "" ? undefined : options.placeholder,
          disabled: options.disabled === true ? true : undefined,
          autocomplete: "off",
          spellcheck: "false",
          "aria-label": (options.label ?? "") === "" ? undefined : options.label,
          "aria-autocomplete": "list",
          "aria-haspopup": "listbox",
          "aria-expanded": live ? "true" : "false",
          // The listbox only exists while the panel is open, so the id reference
          // to it is only present then (select and combobox do the same).
          "aria-controls": live ? listboxId : undefined,
          "data-part": "input",
          "data-slot": "trigger-menu-input",
          "data-trigger": trigger === "" ? undefined : trigger,
          "data-state": live ? "open" : "closed",
          "data-disabled": options.disabled === true ? "" : undefined,
        }),
        live: (current, opts) => {
          const isLive = liveOf(current, opts);
          const currentActive = activeEntryOf(current, opts);
          return {
            "aria-activedescendant":
              !isLive || currentActive === undefined
                ? undefined
                : optionDomId(identifierOf(current, opts), currentActive.index),
          };
        },
        on: (_current, _options, ctx) => ({
          input: (event) => {
            const value = inputValue(event);
            if (value === undefined) {
              return;
            }
            ctx.api.typeText(value, inputCaretEnd(event) ?? value.length);
          },
          keydown: (event) => {
            const key = inputKey(event);
            if (key === undefined || !ctx.api.isOpen()) {
              return;
            }
            if (key === "ArrowDown" || key === "ArrowUp") {
              preventInputDefault(event);
              ctx.api.moveActive(key === "ArrowDown" ? 1 : -1);
              return;
            }
            if (key === "Home" || key === "End") {
              // Home and End are the list's keys while it is open and the caret's
              // otherwise, which is the one rule the two behaviours need.
              preventInputDefault(event);
              ctx.api.edgeActive(key === "End");
              return;
            }
            if (key === "Enter" || key === "Tab") {
              const item = ctx.api.activeItem();
              if (item === undefined) {
                // Nothing to accept: Enter keeps the panel open (the query may
                // still narrow to a row) and Tab leaves the field.
                if (key === "Tab") {
                  ctx.api.close();
                }
                return;
              }
              preventInputDefault(event);
              ctx.api.choose(item);
              return;
            }
            if (key === "Escape" || key === "Esc") {
              // Preventing the default keeps the platform's layer listener from
              // also answering this press: one Escape, one close.
              preventInputDefault(event);
              ctx.api.dismiss();
            }
          },
          // The caret can move without an input event (a press, an arrow key,
          // Home/End while closed), and a match that no longer ends at the caret
          // is not a match.
          keyup: (event) => caretSync(event, ctx.api),
          pointerup: (event) => caretSync(event, ctx.api),
          select: (event) => caretSync(event, ctx.api),
          scroll: (event) => caretSync(event, ctx.api),
          focus: (event) => caretSync(event, ctx.api),
          focusout: () => ctx.api.close(),
        }),
        bind: (el, ctx) => bindMentionMenuInput(el, ctx),
      },
      panel: {
        tag: "div",
        role: "listbox",
        portal: true,
        when: () => live,
        state: () => ({
          open: live,
          label: panelLabel(options.label ?? ""),
          count: entries.length,
        }),
        attrs: (): Record<string, AttrValue> => ({
          id: listboxId,
          role: "listbox",
          "aria-label": panelLabel(options.label ?? ""),
          "data-part": "panel",
          "data-slot": "trigger-menu-content",
          "data-state": "open",
          "data-trigger": trigger === "" ? undefined : trigger,
        }),
        on: () => ({
          // A press on a suggestion must not take focus from the field: the
          // click's own handler is what chooses, and a blur first would close the
          // panel before the click lands.
          pointerdown: (event) => {
            preventInputDefault(event);
          },
        }),
        bind: (el, ctx) => bindMentionMenuPanel(el, ctx),
      },
      list: {
        tag: "div",
        role: "presentation",
        when: () => live,
        state: () => ({ count: entries.length }),
        attrs: (): Record<string, AttrValue> => ({
          // The panel is the listbox: the content element carries the role, and
          // the scroll container between it and the rows is structural.
          role: "presentation",
          "data-part": "list",
          "data-slot": "trigger-menu-list",
          "data-count": entries.length,
        }),
      },
      item: {
        tag: "div",
        role: "option",
        selects: (current, opts, address) => {
          const entry = entryAt(current, opts, address.index);
          return [
            liveOf(current, opts),
            entry?.item.id,
            entry?.item.label,
            entry?.item.disabled === true,
            entry?.index,
            identifierOf(current, opts),
          ];
        },
        when: (_current, _options, address) =>
          live && entryAt(state, options, address.index) !== undefined,
        state: (_current, _options, address) => {
          const entry = entryAt(state, options, address.index);
          return {
            item: entry?.item,
            index: entry?.index,
            highlighted:
              entry !== undefined && state.active !== undefined && state.active === entry.item.id,
            disabled: entry?.item.disabled === true,
          };
        },
        attrs: (_current, _options, address) => {
          const entry = entryAt(state, options, address.index);
          if (entry === undefined) {
            return {};
          }
          const id = optionDomId(identifier, entry.index);
          return {
            ...rowAttributes(entry),
            id,
            // The label alone names the row; the hint beside it describes it.
            "aria-label": entry.item.label,
            "aria-describedby": entry.item.description === undefined ? undefined : `${id}-hint`,
          };
        },
        live: (current, opts, address) => {
          const entry = entryAt(current, opts, address.index);
          const highlighted =
            entry !== undefined &&
            current.active !== undefined &&
            current.active === entry.item.id;
          return {
            "aria-selected": highlighted ? "true" : "false",
            "data-active": highlighted ? "" : undefined,
            "data-highlighted": highlighted ? "" : undefined,
          };
        },
        on: (_current, _options, ctx, address) => {
          const entry = entryAt(state, options, address.index);
          if (entry === undefined || entry.item.disabled === true) {
            return {};
          }
          return { click: () => ctx.api.choose(entry.item.id) };
        },
      },
      icon: {
        tag: "span",
        when: (_current, _options, address) => {
          const entry = entryAt(state, options, address.index);
          return live && entry !== undefined && entry.item.icon !== undefined;
        },
        state: (_current, _options, address) => ({
          icon: entryAt(state, options, address.index)?.item.icon,
        }),
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "icon",
          "data-slot": "trigger-menu-item-icon",
          "aria-hidden": "true",
        }),
      },
      label: {
        tag: "span",
        when: (_current, _options, address) =>
          live && entryAt(state, options, address.index) !== undefined,
        state: (_current, _options, address) => ({
          text: entryAt(state, options, address.index)?.item.label ?? "",
        }),
        attrs: (): Record<string, AttrValue> => ({ "data-part": "label" }),
      },
      hint: {
        tag: "span",
        when: (_current, _options, address) => {
          const entry = entryAt(state, options, address.index);
          return live && entry !== undefined && entry.item.description !== undefined;
        },
        state: (_current, _options, address) => ({
          text: entryAt(state, options, address.index)?.item.description ?? "",
        }),
        attrs: (_current, _options, address): Record<string, AttrValue> => {
          const entry = entryAt(state, options, address.index);
          return {
            id: entry === undefined ? undefined : `${optionDomId(identifier, entry.index)}-hint`,
            "data-part": "hint",
            "data-slot": "trigger-menu-hint",
          };
        },
      },
      group: {
        tag: "div",
        role: "group",
        when: (_current, _options, address) =>
          live && sectionAt(state, options, address.index)?.group !== undefined,
        state: (_current, _options, address) => ({
          label: sectionAt(state, options, address.index)?.group ?? "",
        }),
        attrs: (_current, _options, address): Record<string, AttrValue> => {
          const section = sectionAt(state, options, address.index);
          return {
            role: "group",
            "aria-label": section?.group,
            "data-part": "group",
          };
        },
      },
      "group-label": {
        tag: "span",
        when: (_current, _options, address) =>
          live && sectionAt(state, options, address.index)?.group !== undefined,
        state: (_current, _options, address) => ({
          text: sectionAt(state, options, address.index)?.group ?? "",
        }),
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "group-label",
          "data-slot": "trigger-menu-group-label",
          "aria-hidden": "true",
        }),
      },
      separator: {
        tag: "div",
        role: "none",
        when: (_current, _options, address) => {
          const index = address.index;
          return live && index !== undefined && index > 0 && index < sections.length;
        },
        attrs: (): Record<string, AttrValue> => ({
          // A listbox may only own options and groups, so the rule between two
          // groups is presentational.
          role: "none",
          "aria-hidden": "true",
          "data-part": "separator",
          "data-slot": "trigger-menu-separator",
        }),
      },
      empty: {
        tag: "div",
        role: "status",
        when: () => live && entries.length === 0,
        state: () => ({ text: "No matches" }),
        attrs: (): Record<string, AttrValue> => ({
          role: "status",
          "aria-live": "polite",
          "aria-atomic": "true",
          "data-empty": "",
          "data-part": "empty",
          "data-slot": "trigger-menu-empty",
        }),
      },
      status: {
        tag: "div",
        role: "status",
        when: () => live,
        state: () => ({ text: options.status ?? "" }),
        attrs: (): Record<string, AttrValue> => ({
          role: "status",
          "aria-live": "polite",
          "aria-atomic": "true",
          "data-part": "status",
          "data-slot": "trigger-menu-status",
        }),
      },
    };
  },
  agent: {
    actions: {
      open: {},
      close: {},
      typeText: { args: { text: "string", caret: "number" } },
      choose: { args: { id: "string" } },
    },
  },
});

/** A caret event: report the field's current text and caret, no text change. */
function caretSync(
  event: unknown,
  api: PrimitiveMentionMenuApi,
): void {
  const value = inputValue(event);
  if (value === undefined) {
    return;
  }
  api.syncCaret(value, inputCaretEnd(event) ?? value.length);
}
