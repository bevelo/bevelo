// The pure logic of the `token-input` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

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

