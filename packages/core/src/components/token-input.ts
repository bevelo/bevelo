// A token field: chips the user has committed, plus one text input for the next
// one, and an optional suggestion listbox.
//
// The value is the host's: props.tokens is what renders and onChange says
// what the host should put there next. Nothing here keeps a second copy of the
// list, because a chip field that removed a chip locally against a host that
// refused would disagree with its own data.
//
// The chips are one roving tabindex group (the kit's roving engine owns which
// chip carries tabindex=0), so Tab enters the field once and the arrows walk the
// chips; Delete/Backspace removes the focused chip. Typing goes to the input,
// which becomes a combobox with a listbox when the host offers suggestions.
//
// Two decisions worth naming:
//
// - Enter takes the highlighted suggestion when the listbox is open, and
//   otherwise commits whatever is typed. That is the APG combobox rule, and it
//   means a user who ignored the list gets what they typed.
// - A duplicate label is ignored rather than re-added: the list is a set of
//   labels as far as a person is concerned, and two identical chips are always a
//   mistake.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import { createRovingFocus } from "../engines/roving";
import type { RovingFocus } from "../engines/roving";
import type { Child, Description } from "../render";

/** One committed token. The id is the host's identity; the label is what shows. */
export interface Token {
  readonly id: string;
  readonly label: string;
}

/**
 * The suggestions matching what has been typed, in order.
 *
 * A case-insensitive substring match, not a prefix one: people type the middle
 * of a label when they are searching, and a list that hides those results reads
 * as broken. An empty query matches nothing, so an untouched field does not
 * open a list.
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
export function tokenIdFor(tokens: readonly Token[], label: string): string {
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

export type TokenInputStates = "closed" | "open";

export interface TokenInputEvents {
  /** The input changed; count is how many suggestions match. */
  query: { readonly count: number };
  open: { readonly count: number };
  close: undefined;
  next: { readonly count: number };
  prev: { readonly count: number };
}

export interface TokenInputContext {
  /** Index into the visible options, -1 when none is highlighted. */
  readonly activeIndex: number;
}

/**
 * The listbox is the only part with more than one state, so it is the only part
 * in a machine: closed/open, and which option the arrows are on.
 */
function listboxMachine(initial: () => number) {
  const reset = (): TokenInputContext => ({ activeIndex: initial() });
  return {
    initial: "closed" as const,
    create: reset,
    states: {
      closed: {
        on: {
          open: {
            guard: (_context: TokenInputContext, event: { readonly count: number }) =>
              event.count > 0,
            to: "open" as const,
            assign: (_context: TokenInputContext) => ({ activeIndex: -1 }),
          },
          query: {
            guard: (_context: TokenInputContext, event: { readonly count: number }) =>
              event.count > 0,
            to: "open" as const,
            assign: (_context: TokenInputContext) => ({ activeIndex: -1 }),
          },
        },
      },
      open: {
        on: {
          query: [
            {
              guard: (_context: TokenInputContext, event: { readonly count: number }) =>
                event.count === 0,
              to: "closed" as const,
              assign: (_context: TokenInputContext) => ({ activeIndex: -1 }),
            },
            {
              to: "open" as const,
              assign: (_context: TokenInputContext) => ({ activeIndex: -1 }),
            },
          ],
          open: {
            guard: (_context: TokenInputContext, event: { readonly count: number }) =>
              event.count > 0,
            to: "open" as const,
          },
          next: {
            to: "open" as const,
            assign: (context: TokenInputContext, event: { readonly count: number }) => ({
              activeIndex: context.activeIndex >= event.count - 1 ? 0 : context.activeIndex + 1,
            }),
          },
          prev: {
            to: "open" as const,
            assign: (context: TokenInputContext, event: { readonly count: number }) => ({
              activeIndex:
                context.activeIndex <= 0 ? event.count - 1 : context.activeIndex - 1,
            }),
          },
          close: {
            to: "closed" as const,
            assign: (_context: TokenInputContext) => ({ activeIndex: -1 }),
          },
        },
      },
    },
  };
}

/** Unique per instance, so aria-controls points at this field's own listbox. */
let sequence = 0;

export const tokenInput = defineComponent({
  name: "token-input",
  props: {
    /** The committed tokens; the host owns this list. */
    tokens: prop.list<Token>([]),
    /** Controlled input text. Left out, the field keeps its own copy. */
    inputValue: prop.data<string>(),
    disabled: prop.boolean(false),
    label: prop.text(""),
    placeholder: prop.text(""),
    suggestions: prop.list<string>([]),
    onChange: prop.fn<(tokens: readonly Token[]) => void>().aliasedAs("onTokensChange"),
    onInput: prop.fn<(value: string) => void>().aliasedAs("onInputValueChange"),
    onQueryChange: prop.fn<(query: string) => void>(),
  },
  setup({ props, scope, machine, signal }) {
    let root: HTMLElement | undefined;
    let field: HTMLInputElement | undefined;
    let chipsContainer: HTMLElement | undefined;
    let roving: RovingFocus | undefined;
    const listboxId = `ui-token-listbox-${(sequence += 1)}`;

    const internal = signal(props.peek().inputValue ?? "");

    /** The text in effect: the host's when controlled, ours otherwise. */
    const readInput = (): string => props.peek().inputValue ?? internal.peek();

    const m = machine<TokenInputStates, TokenInputContext, TokenInputEvents>(
      listboxMachine(() => -1),
    );

    const filteredNow = (): readonly string[] =>
      filterSuggestions(props.peek().suggestions, readInput());

    const setInput = (value: string): void => {
      const p = props.peek();
      if (p.disabled) {
        return;
      }
      if (p.inputValue === undefined) {
        internal.set(value);
      }
      p.onInput?.(value);
      p.onQueryChange?.(value);
      m.send("query", { count: filterSuggestions(p.suggestions, value).length });
    };

    const addToken = (label: string): void => {
      const p = props.peek();
      if (p.disabled) {
        return;
      }
      const text = label.trim();
      if (text === "") {
        return;
      }
      // A duplicate is ignored rather than added twice; the typed text stays so
      // the user can see it was not taken.
      if (p.tokens.some((token) => token.label.toLowerCase() === text.toLowerCase())) {
        return;
      }
      p.onChange?.([...p.tokens, { id: tokenIdFor(p.tokens, text), label: text }]);
      setInput("");
    };

    const removeToken = (id: string): void => {
      const p = props.peek();
      if (p.disabled) {
        return;
      }
      const remaining = p.tokens.filter((token) => token.id !== id);
      if (remaining.length === p.tokens.length) {
        return;
      }
      p.onChange?.(remaining);
      // The focused chip may be the one that just left; the input is the one
      // place that always still exists.
      field?.focus();
    };

    // The host's input text is the source of truth when present, and a changed
    // suggestion list has to re-decide whether the listbox is still open.
    scope.effect(() => {
      const p = props();
      const query = p.inputValue ?? internal.peek();
      if (p.inputValue !== undefined && internal.peek() !== p.inputValue) {
        internal.set(p.inputValue);
      }
      m.send("query", { count: filterSuggestions(p.suggestions, query).length });
    });

    scope.effect(() => {
      const p = props();
      if (p.disabled && m.state() === "open") {
        m.send("close", undefined);
      }
    });

    const accessibleName = (): string => {
      const label = props.peek().label;
      return label === "" ? "Tokens" : label;
    };

    const inputRef = (node: Element | null): void => {
      field = node instanceof HTMLInputElement ? node : undefined;
    };
    const chipsRef = (node: Element | null): void => {
      chipsContainer = node instanceof HTMLElement ? node : undefined;
    };

    return {
      api: {
        tokens(): readonly Token[] {
          return props.peek().tokens;
        },
        inputValue(): string {
          return readInput();
        },
        /** Commits a label as if the user had typed and confirmed it. */
        add(label: string): void {
          addToken(label);
        },
        remove(id: string): void {
          removeToken(id);
        },
        focus(): void {
          field?.focus();
        },
      },
      view() {
        const p = props();
        const text = p.inputValue ?? internal();
        const open = m.state() === "open";
        const options = filterSuggestions(p.suggestions, text);
        const activeIndex = m.context().activeIndex;
        const name = accessibleName();
        const disabled = p.disabled;
        const hasListbox = p.suggestions.length > 0;

        const chips: Child[] = p.tokens.map((token) => ({
          tag: "span",
          key: token.id,
          attrs: {
            "data-token": "",
            "data-slot": "token-input-token",
            "data-part": "input-token",
            "data-token-id": token.id,
            "aria-disabled": disabled ? "true" : undefined,
          },
          children: [
            {
              tag: "span",
              attrs: { "data-token-label": "" },
              children: [token.label],
            },
            {
              tag: "button",
              attrs: {
                type: "button",
                "data-remove": "",
                "data-slot": "token-input-token-remove",
                "data-part": "input-token-remove",
                "aria-label": `Remove ${token.label}`,
                // The chip itself is the tab stop; the button is reachable by
                // pointer and by assistive technology, never as a second stop.
                tabindex: -1,
                disabled: disabled ? true : undefined,
              },
              on: {
                click: (event) => {
                  event.preventDefault();
                  removeToken(token.id);
                },
              },
              children: ["\u00d7"],
            },
          ],
        }));

        const listbox: Description | null =
          hasListbox && open && options.length > 0
            ? {
                tag: "ul",
                attrs: {
                  id: listboxId,
                  role: "listbox",
                  "aria-label": `${name} suggestions`,
                  "data-listbox": "",
                  "data-state": "open",
                },
                children: options.map((option, index) => ({
                  tag: "li",
                  key: option,
                  attrs: {
                    id: `${listboxId}-${index}`,
                    role: "option",
                    "aria-selected": index === activeIndex ? "true" : "false",
                    "data-option-index": index,
                  },
                  on: {
                    // Press, not click: committing before the input's blur closes
                    // the list is what makes the option usable at all.
                    pointerdown: (event) => {
                      event.preventDefault();
                      addToken(option);
                    },
                  },
                  children: [option],
                })),
              }
            : null;

        return {
          tag: "div",
          attrs: {
            role: "group",
            "data-slot": "token-input",
            "data-part": "input",
            "aria-label": name,
            "data-state": open ? "open" : "closed",
            "data-disabled": disabled ? "" : undefined,
          },
          children: [
            {
              tag: "div",
              ref: chipsRef,
              attrs: { "data-chips": "", "data-slot": "token-input-host" },
              children: chips,
            },
            {
              tag: "input",
              ref: inputRef,
              attrs: {
                type: "text",
                "data-field": "",
                "data-slot": "token-input-editor",
                "data-part": "input-editor",
                role: hasListbox ? "combobox" : undefined,
                placeholder: p.placeholder || undefined,
                "aria-label": name,
                "aria-expanded": hasListbox ? (open ? "true" : "false") : undefined,
                "aria-autocomplete": hasListbox ? "list" : undefined,
                // The listbox is only in the DOM while it is open, so the
                // reference is too: `hasListbox` says the field can offer one,
                // not that one exists right now.
                "aria-controls": hasListbox && open && options.length > 0 ? listboxId : undefined,
                "aria-activedescendant":
                  open && activeIndex >= 0 ? `${listboxId}-${activeIndex}` : undefined,
                "aria-disabled": disabled ? "true" : undefined,
                disabled: disabled ? true : undefined,
                autocomplete: "off",
                value: text,
              },
              on: {
                input: (event) => {
                  const target = event.target;
                  if (target instanceof HTMLInputElement) {
                    setInput(target.value);
                  }
                },
                focus: () => {
                  const count = filteredNow().length;
                  if (count > 0) {
                    m.send("open", { count });
                  }
                },
                blur: () => {
                  m.send("close", undefined);
                },
                keydown: (event) => {
                  if (!(event instanceof KeyboardEvent) || props.peek().disabled) {
                    return;
                  }
                  const current = props.peek();
                  if (event.key === "Enter") {
                    event.preventDefault();
                    const optionsNow = filteredNow();
                    const index = m.machine.context().activeIndex;
                    const highlighted = m.state() === "open" ? optionsNow[index] : undefined;
                    addToken(highlighted ?? readInput());
                    return;
                  }
                  if (event.key === ",") {
                    event.preventDefault();
                    addToken(readInput());
                    return;
                  }
                  if (event.key === "Backspace" && readInput() === "") {
                    const last = current.tokens.at(-1);
                    if (last) {
                      event.preventDefault();
                      removeToken(last.id);
                    }
                    return;
                  }
                  if (event.key === "ArrowDown") {
                    event.preventDefault();
                    const count = filteredNow().length;
                    if (m.state() === "open") {
                      m.send("next", { count });
                    } else {
                      m.send("open", { count });
                    }
                    return;
                  }
                  if (event.key === "ArrowUp") {
                    if (m.state() !== "open") {
                      return;
                    }
                    event.preventDefault();
                    m.send("prev", { count: filteredNow().length });
                    return;
                  }
                  if (event.key === "Escape") {
                    if (m.state() === "open") {
                      event.preventDefault();
                      m.send("close", undefined);
                    }
                  }
                },
              },
            },
            listbox,
          ],
        };
      },
      mount(element) {
        root = element;

        // The input's value is written only when it differs, so a render never
        // moves the caret while the user types.
        scope.effect(() => {
          const p = props();
          const next = p.inputValue ?? internal();
          if (field && field.value !== next) {
            field.value = next;
          }
        });

        if (chipsContainer) {
          roving = createRovingFocus(chipsContainer, { itemSelector: "[data-token]" });
          scope.add(() => {
            roving?.destroy();
            roving = undefined;
          });

          // A chip is removed by Delete or Backspace while it has focus; the
          // roving engine already owns the arrows and Home/End.
          const onKeyDown = (event: KeyboardEvent): void => {
            if (event.defaultPrevented || props.peek().disabled) {
              return;
            }
            if (event.key !== "Delete" && event.key !== "Backspace") {
              return;
            }
            const target = event.target;
            if (!(target instanceof Element)) {
              return;
            }
            const chip = target.closest("[data-token]");
            if (!chip) {
              return;
            }
            const id = chip.getAttribute("data-token-id");
            if (id === null) {
              return;
            }
            event.preventDefault();
            removeToken(id);
          };
          chipsContainer.addEventListener("keydown", onKeyDown);
          scope.add(() => chipsContainer?.removeEventListener("keydown", onKeyDown));

          // Chips come and go with props, and the tab stop has to follow them;
          // the engine cannot observe its own container.
          scope.effect(() => {
            props();
            roving?.refresh();
          });
        }

        return () => {
          root = undefined;
          field = undefined;
          chipsContainer = undefined;
        };
      },
    };
  },
});
