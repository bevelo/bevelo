// A token field primitive: chips the user has committed, plus one text input for
// the next one, and an optional suggestion listbox.
//
// The token list is the host's: `tokens` is what renders and `onChange` (the
// older `onTokensChange`) says what the host should put there next. Nothing here
// keeps a second copy of the list, because a chip field that removed a chip
// locally against a host that refused would disagree with its own data.
//
// The one piece of state with transitions is the suggestion listbox: closed or
// open, and which option the highlight is on. The view-based component kept it in
// a machine; the kernel has none, so the same transitions (query, open, next,
// prev, close) are written out in `api` and `sync`, with the guards preserved:
//
//   query(count>0)  -> open, highlight cleared
//   query(count=0)  -> closed, highlight cleared
//   open(count>0)   -> open from closed; a no-op while already open
//   next / prev     -> open only, wrapping at the ends
//   close           -> closed
//
// A `signature` of the text and the match count is what makes those transitions
// idempotent: the adapter resends the host's options on every render, and without
// it a re-render would clear the user's highlight on every keystroke.
//
// Two decisions worth naming, both carried over:
//
// - Enter takes the highlighted suggestion when the listbox is open, and
//   otherwise commits whatever is typed. That is the APG combobox rule.
// - A duplicate label is ignored rather than re-added: the list is a set of
//   labels as far as a person is concerned.
//
// Roving over the chips: the primitive owns the tab stop (`focusId`) and the
// movement model (`stepFocus`/`edgeFocus`, clamping, skipping nothing because a
// disabled field has no tab stop at all); the adapter focuses the chip whose
// `data-token-id` is the new id, because focusing an element is DOM and the kernel
// has none. Chunky per-chip Delete/Backspace removal lives on the chips container.
//
// Ids: the listbox id is per instance. When the adapter supplies `idSeed` (React's
// useId / Solid's createUniqueId) it is stable across a server render and
// hydration; without one a module counter keeps instances apart, which is unique
// within a document but not across two server renders.
//
// Parts are addressed by token/option index (`part("input-token", { index })`).
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import {
  bindTokenInputChips,
  bindTokenInputEditor,
  requestTokenInputFocus,
} from "../bindings/text-field-behavior";
import { inputDefaultPrevented, inputKey, inputValue, preventInputDefault } from "../kernel/input";
import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";

/** One committed token. The id is the host's identity; the label is what shows. */
export interface PrimitiveToken {
  readonly id: string;
  readonly label: string;
}

export type PrimitiveTokenInputOptions = {
  /** The committed tokens; the host owns this list. */
  tokens?: readonly PrimitiveToken[];
  /** Controlled input text. Left out, the field keeps its own copy. */
  inputValue?: string;
  disabled?: boolean;
  label?: string;
  placeholder?: string;
  suggestions?: readonly string[];
  /** Reports the next token list; the host owns what follows. */
  onChange?: (tokens: readonly PrimitiveToken[]) => void;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onTokensChange?: (tokens: readonly PrimitiveToken[]) => void;
  /** Reports the input text on every edit. */
  onInput?: (value: string) => void;
  /** Older name for `onInput`; folded by the kernel, one call per gesture. */
  onInputValueChange?: (value: string) => void;
  /** Reports the same text as `onInput`, for hosts that only want the query. */
  onQueryChange?: (query: string) => void;
  /** The adapter's document-unique seed for the listbox id. */
  idSeed?: string;
};

export type PrimitiveTokenInputState = {
  /** The text in effect: the host's when controlled, the field's own otherwise. */
  inputValue: string;
  open: boolean;
  /** Index into the visible options, -1 when none is highlighted. */
  activeIndex: number;
  /** The last (text, count) pair the listbox transitions ran on. */
  signature: string;
  /** The chip carrying the tab stop, or "" when there is none. */
  focusId: string;
  disabled: boolean;
  /** Distinguishes instances that were given no idSeed. */
  sequence: number;
};

export type PrimitiveTokenInputApi = {
  tokens(): readonly PrimitiveToken[];
  inputValue(): string;
  /** The suggestions matching the current text, in order. */
  visibleOptions(): string[];
  activeIndex(): number;
  isOpen(): boolean;
  /** The machine's `open`: opens on matches; a no-op while already open. */
  open(): void;
  /** The machine's `close`: closes and clears the highlight. */
  close(): void;
  /** The machine's `next`: moves the highlight forward, wrapping at the end. */
  next(): void;
  /** The machine's `prev`: moves the highlight back, wrapping at the start. */
  prev(): void;
  /** Commits a label as if the user had typed and confirmed it. */
  add(label: string): void;
  remove(id: string): void;
  /** Applies typed text: reports it, then transitions the listbox. */
  setInput(value: string): void;
  /** Makes one chip the tab stop without focusing it. */
  setFocus(id: string): void;
  /** Moves the chip tab stop one chip forward or back; clamps at the ends. */
  stepFocus(delta: 1 | -1): void;
  /** Moves the chip tab stop to the first or last chip. */
  edgeFocus(to: "first" | "last"): void;
  /** The chip carrying the tab stop, or "". */
  focusId(): string;
  /** This instance's listbox element id. */
  listboxId(): string;
};

/**
 * The suggestions matching what has been typed, in order.
 *
 * A case-insensitive substring match, not a prefix one; an empty query matches
 * nothing, so an untouched field does not open a list. Local rather than imported
 * from ./components/token-input so the primitive does not pull the view-based
 * component's module into its graph; the two must stay in step.
 */
export function filterSuggestions(
  suggestions: readonly string[],
  query: string,
): readonly string[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") {
    return [];
  }
  return suggestions.filter((suggestion) => suggestion.toLowerCase().includes(needle));
}

/** An id for a new token, derived from its label and unique within the list. */
export function tokenIdFor(tokens: readonly PrimitiveToken[], label: string): string {
  const base =
    label
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "token";
  const used = new Set(tokens.map((token) => token.id));
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate)) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  return candidate;
}

/** Unique per instance, so two fields in one document do not share a listbox id. */
let sequence = 0;

function listboxIdOf(options: PrimitiveTokenInputOptions, current: PrimitiveTokenInputState): string {
  const seed = options.idSeed ?? "";
  return "ui-token-listbox-" + (seed === "" ? String(current.sequence) : seed);
}

function signatureOf(text: string, count: number): string {
  return text + "\u0000" + String(count);
}

function tokenAt(
  tokens: readonly PrimitiveToken[],
  index: number | undefined,
): PrimitiveToken | undefined {
  return index === undefined ? undefined : tokens[index];
}

export const tokenInputPrimitive = definePrimitive<
  PrimitiveTokenInputOptions,
  PrimitiveTokenInputState,
  PrimitiveTokenInputApi
>({
  name: "token-input",
  defaults: {
    tokens: [],
    disabled: false,
    label: "",
    placeholder: "",
    suggestions: [],
  },
  options: {
    tokens: "list",
    inputValue: "string",
    disabled: "boolean",
    label: "string",
    placeholder: "string",
    suggestions: "list",
    onChange: "callback",
    onTokensChange: "callback",
    onInput: "callback",
    onInputValueChange: "callback",
    onQueryChange: "callback",
    idSeed: "id",
  },
  controlled: ["inputValue"],
  aliasedAs: {
    onChange: ["onTokensChange"],
    onInput: ["onInputValueChange"],
  },
  state: (options) => {
    const text = options.inputValue ?? "";
    const count = filterSuggestions(options.suggestions ?? [], text).length;
    return {
      inputValue: text,
      // The view-based component's mount effect ran the first query, so a field
      // created with text that already matches opens with the list. A disabled
      // field never opens.
      open: options.disabled !== true && count > 0,
      activeIndex: -1,
      signature: signatureOf(text, count),
      focusId: options.tokens?.[0]?.id ?? "",
      disabled: options.disabled === true,
      sequence: (sequence += 1),
    };
  },
  sync: (options, state) => {
    const tokens = options.tokens ?? [];
    const disabled = options.disabled === true;
    const text = options.inputValue ?? state.inputValue;
    const count = filterSuggestions(options.suggestions ?? [], text).length;
    const signature = signatureOf(text, count);
    // A changed text or match count is the machine's `query`: it re-decides
    // whether the list is open and clears the highlight. An unchanged pair must
    // not fire, or every adapter re-render would drop the user's highlight.
    const queried = signature !== state.signature;
    const focusId =
      state.focusId !== "" && tokens.some((token) => token.id === state.focusId)
        ? state.focusId
        : tokens[0]?.id ?? "";
    return {
      disabled,
      open: disabled ? false : queried ? count > 0 : state.open,
      activeIndex: disabled || queried ? -1 : state.activeIndex,
      ...(queried ? { signature } : {}),
      ...(focusId === state.focusId ? {} : { focusId }),
    };
  },
  api: ({ get, set, options, emit }) => {
    const text = (): string => get().inputValue;
    const visible = (): string[] => [
      ...filterSuggestions(options().suggestions ?? [], text()),
    ];
    const listboxId = (): string => listboxIdOf(options(), get());
    /** The machine's `query` event: open on matches, closed otherwise. */
    const query = (value: string, count: number): void => {
      set({ open: count > 0, activeIndex: -1, signature: signatureOf(value, count) });
    };
    /** The machine's `open` event: no transition while already open. */
    const openList = (): void => {
      if (get().open || visible().length === 0) {
        return;
      }
      set({ open: true, activeIndex: -1 });
    };
    const closeList = (): void => {
      if (!get().open) {
        return;
      }
      set({ open: false, activeIndex: -1 });
    };
    const stepOption = (delta: 1 | -1): void => {
      if (!get().open) {
        return;
      }
      const count = visible().length;
      if (count === 0) {
        return;
      }
      const index = get().activeIndex;
      const next =
        delta > 0
          ? index >= count - 1
            ? 0
            : index + 1
          : index <= 0
            ? count - 1
            : index - 1;
      set({ activeIndex: next });
    };
    const setInput = (value: string): void => {
      const current = options();
      if (current.disabled === true) {
        return;
      }
      // A controlled field's text is the host's: report the edit, do not write it.
      if (current.inputValue === undefined) {
        set({ inputValue: value });
      }
      emit("onInput", value);
      emit("onQueryChange", value);
      query(value, filterSuggestions(current.suggestions ?? [], value).length);
    };
    const addToken = (label: string): void => {
      const current = options();
      if (current.disabled === true) {
        return;
      }
      const trimmed = label.trim();
      if (trimmed === "") {
        return;
      }
      const tokens = current.tokens ?? [];
      // A duplicate is ignored rather than added twice; the typed text stays so
      // the user can see it was not taken.
      if (tokens.some((token) => token.label.toLowerCase() === trimmed.toLowerCase())) {
        return;
      }
      emit("onChange", [...tokens, { id: tokenIdFor(tokens, trimmed), label: trimmed }]);
      setInput("");
    };
    const removeToken = (id: string): void => {
      const current = options();
      if (current.disabled === true) {
        return;
      }
      const tokens = current.tokens ?? [];
      const remaining = tokens.filter((token) => token.id !== id);
      if (remaining.length === tokens.length) {
        return;
      }
      emit("onChange", remaining);
    };
    const setFocus = (id: string): void => {
      if (get().focusId !== id) {
        set({ focusId: id });
      }
    };
    return {
      tokens() {
        return options().tokens ?? [];
      },
      inputValue() {
        return text();
      },
      visibleOptions() {
        return visible();
      },
      activeIndex() {
        return get().activeIndex;
      },
      isOpen() {
        return get().open;
      },
      open() {
        openList();
      },
      close() {
        closeList();
      },
      next() {
        stepOption(1);
      },
      prev() {
        stepOption(-1);
      },
      add(label) {
        addToken(label);
      },
      remove(id) {
        removeToken(id);
      },
      setInput,
      setFocus,
      stepFocus(delta) {
        const current = options();
        if (current.disabled === true) {
          return;
        }
        const tokens = current.tokens ?? [];
        if (tokens.length === 0) {
          return;
        }
        const index = tokens.findIndex((token) => token.id === get().focusId);
        const start = index === -1 ? (delta > 0 ? -1 : 0) : index;
        const next = start + delta;
        // Movement clamps at the ends, like the view-based engine.
        if (next < 0 || next >= tokens.length) {
          return;
        }
        const target = tokens[next];
        if (target !== undefined) {
          setFocus(target.id);
        }
      },
      edgeFocus(to) {
        const current = options();
        if (current.disabled === true) {
          return;
        }
        const tokens = current.tokens ?? [];
        const target = to === "first" ? tokens[0] : tokens[tokens.length - 1];
        if (target !== undefined) {
          setFocus(target.id);
        }
      },
      focusId() {
        return get().focusId;
      },
      listboxId,
    };
  },
  slots: (_state, options) => {
    const tokens = options.tokens ?? [];
    const suggestions = options.suggestions ?? [];
    const fieldDisabled = options.disabled === true;
    const name = options.label === "" ? "Tokens" : options.label;
    const hasListbox = suggestions.length > 0;

    const visibleOf = (current: PrimitiveTokenInputState): string[] => [
      ...filterSuggestions(suggestions, current.inputValue),
    ];
    const listboxOf = (current: PrimitiveTokenInputState): string =>
      listboxIdOf(options, current);
    const optionAt = (
      current: PrimitiveTokenInputState,
      index: number | undefined,
    ): string | undefined => (index === undefined ? undefined : visibleOf(current)[index]);

    const listboxState = (current: PrimitiveTokenInputState): Record<string, unknown> => ({
      open: current.open,
      options: visibleOf(current),
      activeIndex: current.activeIndex,
      count: visibleOf(current).length,
      disabled: current.disabled,
    });

    return {
      // The group element: shared by `root` and its `input` alias, which is the
      // name the view-based component gives the root (`data-part="input"`).
      root: {
        tag: "div",
        role: "group",
        selects: (current) => [
          current.open,
          current.disabled,
          current.activeIndex,
          current.inputValue,
        ],
        state: (current) => ({
          ...listboxState(current),
          text: current.inputValue,
        }),
        attrs: (current): Record<string, AttrValue> => ({
          role: "group",
          "data-slot": "token-input",
          "data-part": "input",
          "aria-label": name,
          "data-state": current.open ? "open" : "closed",
          "data-disabled": current.disabled ? "" : undefined,
        }),
      },
      input: {
        tag: "div",
        role: "group",
        selects: (current) => [
          current.open,
          current.disabled,
          current.activeIndex,
          current.inputValue,
        ],
        state: (current) => ({
          ...listboxState(current),
          text: current.inputValue,
        }),
        attrs: (current): Record<string, AttrValue> => ({
          role: "group",
          "data-slot": "token-input",
          "data-part": "input",
          "aria-label": name,
          "data-state": current.open ? "open" : "closed",
          "data-disabled": current.disabled ? "" : undefined,
        }),
      },
      // The chips row. It is not a `data-part` in the view component's markup; it
      // carries the chip roving keys and the per-chip Delete/Backspace removal.
      chips: {
        tag: "div",
        selects: (current, opts) => [current.disabled, (opts.tokens ?? []).length],
        state: (current) => ({ disabled: current.disabled, count: tokens.length }),
        attrs: (): Record<string, AttrValue> => ({
          "data-chips": "",
          "data-slot": "token-input-host",
        }),
        bind: bindTokenInputChips,
        // Keys are handled on each chip, whose address already carries the token id.
      },
      "input-token": {
        tag: "span",
        when: (_current, _options, at) => tokenAt(tokens, at.index) !== undefined,
        selects: (current, opts, at) => {
          const token = tokenAt(opts.tokens ?? [], at.index);
          return [
            token?.id,
            token?.label,
            current.disabled,
            token !== undefined && current.focusId === token.id,
          ];
        },
        state: (current, _options, at) => {
          const token = tokenAt(tokens, at.index);
          return {
            token,
            id: token?.id,
            label: token?.label ?? "",
            disabled: current.disabled,
            tabStop: token !== undefined && !current.disabled && current.focusId === token.id,
          };
        },
        attrs: (current, _options, at): Record<string, AttrValue> => {
          const token = tokenAt(tokens, at.index);
          if (token === undefined) {
            return {};
          }
          return {
            "data-token": "",
            "data-slot": "token-input-token",
            "data-part": "input-token",
            "data-token-id": token.id,
            "aria-disabled": current.disabled ? "true" : undefined,
            // A disabled field has no tab stop inside it, exactly as the roving
            // engine's refresh left every chip at tabindex=-1.
            tabindex: !current.disabled && current.focusId === token.id ? 0 : -1,
          };
        },
        on: (_current, _options, ctx, at) => {
          const token = tokenAt(tokens, at.index);
          if (token === undefined) {
            return {};
          }
          return {
            // Pointer focus and Tab both land on a chip without a keydown.
            focus: () => ctx.api.setFocus(token.id),
            keydown: (event) => {
              if (inputDefaultPrevented(event) || fieldDisabled) {
                return;
              }
              const key = inputKey(event);
              if (key === "Delete" || key === "Backspace") {
                preventInputDefault(event);
                ctx.api.remove(token.id);
                requestTokenInputFocus(ctx.api, "editor");
                return;
              }
              if (key === "ArrowRight" || key === "ArrowLeft") {
                preventInputDefault(event);
                ctx.api.setFocus(token.id);
                ctx.api.stepFocus(key === "ArrowRight" ? 1 : -1);
                requestTokenInputFocus(ctx.api, "chip");
                return;
              }
              if (key === "Home") {
                preventInputDefault(event);
                ctx.api.edgeFocus("first");
                requestTokenInputFocus(ctx.api, "chip");
                return;
              }
              if (key === "End") {
                preventInputDefault(event);
                ctx.api.edgeFocus("last");
                requestTokenInputFocus(ctx.api, "chip");
              }
            },
          };
        },
      },
      "input-token-remove": {
        tag: "button",
        when: (_current, _options, at) => tokenAt(tokens, at.index) !== undefined,
        selects: (current, opts, at) => {
          const token = tokenAt(opts.tokens ?? [], at.index);
          return [token?.id, token?.label, current.disabled];
        },
        state: (_current, _options, at) => {
          const token = tokenAt(tokens, at.index);
          return { token, label: token?.label ?? "", disabled: fieldDisabled };
        },
        attrs: (current, _options, at): Record<string, AttrValue> => {
          const token = tokenAt(tokens, at.index);
          if (token === undefined) {
            return {};
          }
          return {
            type: "button",
            "data-remove": "",
            "data-slot": "token-input-token-remove",
            "data-part": "input-token-remove",
            "aria-label": `Remove ${token.label}`,
            // The chip itself is the tab stop; the button is reachable by pointer
            // and by assistive technology, never as a second stop.
            tabindex: -1,
            disabled: current.disabled ? true : undefined,
          };
        },
        on: (_current, _options, ctx, at) => {
          const token = tokenAt(tokens, at.index);
          if (token === undefined) {
            return {};
          }
          return {
            click: (event) => {
              preventInputDefault(event);
              ctx.api.remove(token.id);
              requestTokenInputFocus(ctx.api, "editor");
            },
          };
        },
      },
      "input-editor": {
        tag: "input",
        selects: (current, opts) => [
          current.inputValue,
          current.open,
          current.activeIndex,
          current.disabled,
          opts.placeholder,
          opts.suggestions?.length ?? 0,
        ],
        state: (current) => ({
          text: current.inputValue,
          open: current.open,
          activeIndex: current.activeIndex,
          disabled: current.disabled,
        }),
        attrs: (current): Record<string, AttrValue> => {
          const visible = visibleOf(current);
          const id = listboxOf(current);
          return {
            type: "text",
            "data-field": "",
            "data-slot": "token-input-editor",
            "data-part": "input-editor",
            role: hasListbox ? "combobox" : undefined,
            placeholder: options.placeholder === "" ? undefined : options.placeholder,
            "aria-label": name,
            "aria-expanded": hasListbox ? (current.open ? "true" : "false") : undefined,
            "aria-autocomplete": hasListbox ? "list" : undefined,
            // The listbox is only in the DOM while it is open, so the reference
            // is too: `hasListbox` says the field can offer one, not that one
            // exists right now.
            "aria-controls": hasListbox && current.open && visible.length > 0 ? id : undefined,
            "aria-activedescendant":
              current.open && current.activeIndex >= 0
                ? `${id}-${current.activeIndex}`
                : undefined,
            "aria-disabled": current.disabled ? "true" : undefined,
            disabled: current.disabled ? true : undefined,
            autocomplete: "off",
            // The adapter keeps this value live (a controlled field's text is the
            // primitive's, and the primitive re-renders it).
            value: current.inputValue,
          };
        },
        bind: bindTokenInputEditor,
        on: (_current, _options, ctx) => ({
          input: (event) => {
            const value = inputValue(event);
            if (value !== undefined) {
              ctx.api.setInput(value);
              const target = (event as { target?: unknown } | null)?.target as
                | { value?: unknown }
                | null;
              const live = ctx.api.inputValue();
              if (target !== null && typeof target.value === "string" && target.value !== live) {
                target.value = live;
              }
            }
          },
          focus: () => {
            // Focusing a field with matches opens the list, the combobox
            // behaviour the view-based component had. The machine's `open` is a
            // no-op while already open.
            ctx.api.open();
          },
          blur: () => {
            ctx.api.close();
          },
          keydown: (event) => {
            if (options.disabled === true) {
              return;
            }
            const key = inputKey(event);
            const open = ctx.api.isOpen();
            if (key === "Enter") {
              preventInputDefault(event);
              const matching = ctx.api.visibleOptions();
              const activeIndex = ctx.api.activeIndex();
              const highlighted =
                open && activeIndex >= 0 ? matching[activeIndex] : undefined;
              ctx.api.add(highlighted ?? ctx.api.inputValue());
              return;
            }
            if (key === ",") {
              preventInputDefault(event);
              ctx.api.add(ctx.api.inputValue());
              return;
            }
            if (key === "Backspace" && ctx.api.inputValue() === "") {
              const last = tokens[tokens.length - 1];
              if (last !== undefined) {
                preventInputDefault(event);
                ctx.api.remove(last.id);
              }
              return;
            }
            if (key === "ArrowDown") {
              preventInputDefault(event);
              if (open) {
                ctx.api.next();
              } else {
                ctx.api.open();
              }
              return;
            }
            if (key === "ArrowUp") {
              if (!open) {
                return;
              }
              preventInputDefault(event);
              ctx.api.prev();
              return;
            }
            if (key === "Escape" && open) {
              preventInputDefault(event);
              ctx.api.close();
            }
          },
        }),
      },
      listbox: {
        tag: "ul",
        role: "listbox",
        when: (current) =>
          hasListbox && current.open && visibleOf(current).length > 0,
        selects: (current, opts) => {
          const list = filterSuggestions(opts.suggestions ?? [], current.inputValue);
          return [
            (opts.suggestions ?? []).length > 0 && current.open && list.length > 0,
            current.activeIndex,
            list.length,
          ];
        },
        state: listboxState,
        attrs: (current): Record<string, AttrValue> => ({
          id: listboxOf(current),
          role: "listbox",
          "aria-label": `${name} suggestions`,
          "data-listbox": "",
          "data-state": "open",
        }),
      },
      option: {
        tag: "li",
        role: "option",
        when: (current, _options, at) =>
          hasListbox && current.open && optionAt(current, at.index) !== undefined,
        selects: (current, opts, at) => {
          const list = filterSuggestions(opts.suggestions ?? [], current.inputValue);
          const opt = at.index === undefined ? undefined : list[at.index];
          return [
            (opts.suggestions ?? []).length > 0 && current.open && opt !== undefined,
            opt,
            at.index === current.activeIndex,
          ];
        },
        state: (current, _options, at) => ({
          option: optionAt(current, at.index),
          index: at.index,
          activeIndex: current.activeIndex,
          selected: at.index !== undefined && at.index === current.activeIndex,
        }),
        attrs: (current, _options, at): Record<string, AttrValue> => {
          const index = at.index ?? -1;
          return {
            id: `${listboxOf(current)}-${index}`,
            role: "option",
            "aria-selected": index === current.activeIndex ? "true" : "false",
            "data-option-index": index,
          };
        },
        on: (current, _options, ctx, at) => {
          const option = optionAt(current, at.index);
          if (option === undefined) {
            return {};
          }
          return {
            // Press, not click: committing before the input's blur closes the
            // list is what makes the option usable at all.
            pointerdown: (event) => {
              preventInputDefault(event);
              ctx.api.add(option);
            },
          };
        },
      },
    };
  },
  agent: {
    actions: ["open", "close", "add", "remove", "setInput"],
    contract: ({ api }) => ({
      state: () => JSON.stringify(api.tokens().map((token) => token.label)),
      restore: (value) => {
        try {
          const labels = JSON.parse(value);
          if (!Array.isArray(labels) || !labels.every((item) => typeof item === "string")) {
            return false;
          }
          for (const existing of api.tokens()) api.remove(existing.id);
          for (const label of labels) api.add(label);
          return true;
        } catch {
          return false;
        }
      },
    }),
  },
});
