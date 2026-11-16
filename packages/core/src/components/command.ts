// A command palette: one search field over a host-owned command list.
//
// The interaction has exactly two states (closed, open), so the open/closed
// graph is a machine and everything else is derived from props and the query:
//
//   props.groups + query  -> filterCommandGroups -> what is on screen
//   activeId signal       -> aria-selected / aria-activedescendant
//
// Three decisions shape the rest:
//
// 1. Focus never leaves the input. A command palette is typed into, and moving
//    DOM focus onto an option would lose the caret; the active option is
//    published through aria-activedescendant instead, which is the APG combobox
//    pattern. Options therefore carry no tabindex at all.
// 2. The panel is portalled and centred with position:fixed + translate, not by
//    the positioning engine. It is anchored to the viewport, not to a trigger,
//    so there is no rect to compute and nothing to flip.
// 3. While open the palette is a layer. An outside press closes it through
//    bindDismissals (like popover), and Tab cycles inside the panel while it is
//    visible, so the palette cannot be left open behind a keyboard that has
//    tabbed away from it. Both are released on close: a closed palette must not
//    swallow presses or hold focus. Escape still closes from inside the panel,
//    where the input's own handler claims it first.
// 4. Query is controlled the same way dialog's open is: a present `query` prop
//    makes it controlled and typing is reported through `onInput`; when
//    the prop is absent the palette owns the text. Without the callback a
//    controlled query would be write-only, so the callback exists even though
//    the brief did not list it.
//
// The keyboard model and the match/rank behind the filter are foundation/lists'
// (keyboard.ts, filter.ts): this file decides what a palette does with a step —
// run, close, search — not where a step lands.
//
// Keyboard registration is deliberately absent: an `openShortcut` prop ("mod+k")
// would need a document-level key listener with modifier normalisation, focus
// restoration and collision policy — that is a shortcuts layer's job, not a
// component's. The host binds the shortcut and calls api.open()/api.toggle().
//
// @stable — follows semver.

import { defineComponent, panelSlot, prop } from "../component";
import type { Slots } from "../component";
import { listIntent, matchesQuery, moveTarget, rankItems } from "../foundation/lists";
import type { ListStep } from "../foundation/lists";
import { instanceIdFor, lazyInstanceId } from "../id";
import { bindDismissals, rememberFocus, trapFocus } from "../platform";
import type { AttrValue, Child } from "../render";
import { atom } from "../signal";

/** Why the palette opened or closed; reported to the host. */
export type CommandDismissReason = "escape-key" | "outside-press" | "run" | "imperative";

/** One runnable command. */
export interface CommandItem {
  /** Stable identity; `onRun` and `api.run` report this. */
  readonly id: string;
  /** The text shown in the row and matched by the default filter. */
  readonly label: string;
  /** Extra search terms that are not shown. */
  readonly keywords?: readonly string[];
  /** A display-only hint ("mod+k"); the palette does not bind it. */
  readonly shortcut?: string;
  /** An icon rendered before the label; description content, so it is
   * aria-hidden and the row's name stays the label. */
  readonly icon?: readonly Child[];
  /** Disabled rows stay rendered but can never become active or run. */
  readonly disabled?: boolean;
  /** The item's own action, run before `onRun` is reported. */
  readonly run?: () => void;
}

/** One titled section of commands. */
export interface CommandGroup {
  readonly id: string;
  readonly label: string;
  readonly items: readonly CommandItem[];
}

/** Decides whether an item matches the query. Pure, so a host can replace it. */
/** The bit of a shortcuts registry the palette uses; see @ui-kit/shortcuts. */
export interface ShortcutRegistrar {
  register(
    keys: string,
    handler: (event: KeyboardEvent) => void,
    options?: { id?: string; description?: string; scope?: string },
  ): () => void;
}

export type CommandFilter = (item: CommandItem, query: string) => boolean;

/** The text an item is matched by: its label first, then every keyword, scored
 * separately so a "starts with" rank stays meaningful for each piece. */
function itemSearchText(item: CommandItem): readonly string[] {
  return [item.label, ...(item.keywords ?? [])];
}

/** Matches the label and every keyword, folded the way every search here folds;
 * an empty query matches all. */
export const defaultCommandFilter: CommandFilter = (item, query) =>
  itemSearchText(item).some((piece) => matchesQuery(piece, query));

/** A group with only the items that survived the filter. */
export interface CommandMatch {
  readonly group: CommandGroup;
  readonly items: readonly CommandItem[];
}

/**
 * The filtering contract, exported so a host can render its own count or test
 * the same predicate the palette uses. Empty groups are dropped, because a
 * heading with no rows under it is noise.
 *
 * The default does more than filter: it ranks (filter.ts' `rankItems`), because
 * the row Enter runs should be the row the reader meant rather than the first one
 * that happened to match. Ties keep the host's order, and the groups keep it too
 * — group order is the document order a screen reader reads. A host's predicate
 * answers yes or no, so it filters without ranking.
 */
export function filterCommandGroups(
  groups: readonly CommandGroup[],
  query: string,
  filter?: CommandFilter,
): CommandMatch[] {
  const matches: CommandMatch[] = [];
  for (const group of groups) {
    const items =
      filter === undefined
        ? rankItems(group.items, query, itemSearchText)
        : group.items.filter((item) => filter(item, query));
    if (items.length > 0) {
      matches.push({ group, items });
    }
  }
  return matches;
}

/** The imperative surface an adapter exposes. */
export interface CommandApi {
  /** Whether the palette is open right now. */
  isOpen(): boolean;
  open(): void;
  close(): void;
  toggle(): void;
  /** The query currently in effect. */
  query(): string;
  /** Replaces the query, exactly as typing would. */
  setQuery(value: string): void;
  /** The id of the active option, if one is active. */
  activeId(): string | undefined;
  /** Runs a command by id, even when the filter hides it. False when disabled or unknown. */
  run(id: string): boolean;
}

type CommandStates = "closed" | "open";

interface CommandEvents {
  open: { reason: CommandDismissReason };
  close: { reason: CommandDismissReason };
  toggle: { reason: CommandDismissReason };
  sync: { open: boolean };
}

/** The machine's context is empty: the state name is the whole truth. */
type NoContext = Record<never, never>;

/** One rendered option, tagged with where it sits in the filtered tree. */
interface FlatOption {
  readonly groupIndex: number;
  readonly itemIndex: number;
  readonly item: CommandItem;
}

export const command = defineComponent({
  name: "command",
  props: {
    /** A present value makes the palette controlled. */
    open: prop.data<boolean>(),
    /** What is open when the host does not control it. */
    defaultOpen: prop.boolean(false),
    /** A present value makes the query controlled; typing is then reported. */
    query: prop.data<string>(),
    /** Placeholder for the search field. */
    placeholder: prop.text("Type a command…"),
    /** The palette's accessible name. */
    label: prop.text("Command palette"),
    /** The commands, grouped and titled. */
    groups: prop.list<CommandGroup>([]),
    /** Reports the id of the command that was run and closed the palette. */
    onRun: prop.fn<(id: string) => void>(),
    /** Reports every open request; the host owns what follows. */
    onOpenChange: prop.fn<(open: boolean, reason: CommandDismissReason) => void>(),
    /** Reports typing; required for a controlled query to be useful. */
    onInput: prop.fn<(query: string) => void>().aliasedAs("onQueryChange"),
    /** Overrides label+keyword matching. */
    filter: prop.fn<CommandFilter>(),
    /**
     * A chord that opens the palette, like "mod+k". Structural, so any object with a
     * `register` method works — normally `createShortcuts()` from @ui-kit/shortcuts.
     * Core does not depend on that package: the palette is told what to register
     * with, the same way it is told what to render.
     */
    shortcuts: prop.data<ShortcutRegistrar>(),
    /** The chord registered with `shortcuts`, e.g. "mod+k". */
    openShortcut: prop.text(""),
    /** Id prefix for the field and the listbox. Pass it for a stable id in
     * server-rendered output; generated when absent. */
    id: prop.text(""),
  },
  setup({ props, machine, scope }) {
    // Allocated on first use, so a host id costs no counter value.
    const autoId = lazyInstanceId("command");
    const uid = (): string => instanceIdFor(props.peek().id, autoId);
    const listboxId = (): string => uid() + "-listbox";
    const inputId = (): string => uid() + "-input";

    const slots: Slots = {};
    let input: HTMLInputElement | undefined;
    let panelElement: HTMLElement | undefined;
    let mounted = false;
    let pendingFocus = false;
    let openSeen = false;
    let releaseFocus: (() => void) | undefined;
    let releaseDismissals: (() => void) | undefined;
    let releaseShortcut: (() => void) | undefined;
    let releaseTrap: (() => void) | undefined;
    let boundChord: string | undefined;
    let boundRegistrar: ShortcutRegistrar | undefined;
    // Registered once: the chord opens the palette, and the host puts
    // aria-keyshortcuts on whatever it renders as a trigger (the panel is
    // portalled, so the palette cannot name a control it does not own).
    const bindShortcut = () => {
      releaseShortcut?.();
      releaseShortcut = undefined;
      const p = props.peek();
      const registrar = p.shortcuts;
      if (!registrar || p.openShortcut === "") {
        return;
      }
      boundChord = p.openShortcut;
      boundRegistrar = registrar;
      releaseShortcut = registrar.register(
        p.openShortcut,
        () => {
          // The chord is a user gesture like a click on a trigger, so it goes
          // through the same request path: controlled hosts hear it, uncontrolled
          // ones move their machine.
          request(!isOpenNow(), "imperative");
        },
        { id: uid() + "-open", description: "Open the command palette" },
      );
    };

    // A changed chord or a replaced registry rebinds; an unchanged one does not,
    // so a re-render never churns the host's registry.
    scope.effect(() => {
      const p = props();
      if (!mounted) {
        return;
      }
      if (p.openShortcut !== boundChord || p.shortcuts !== boundRegistrar) {
        bindShortcut();
      }
    });

    const queryText = atom(props.peek().query ?? "");
    const activeId = atom<string | undefined>(undefined);

    const m = machine<CommandStates, NoContext, CommandEvents>({
      initial: props.peek().defaultOpen ? "open" : "closed",
      create: () => ({}),
      states: {
        closed: {
          on: {
            open: {
              to: "open",
              effect: (_context, event) => openTransition(event.reason),
            },
            toggle: {
              to: "open",
              effect: (_context, event) => openTransition(event.reason),
            },
            // A controlled prop arriving as a value is not a user request, so it
            // resets the palette without reporting back what the host already owns.
            sync: {
              guard: (_context, event) => event.open,
              to: "open",
              effect: () => resetForOpen(),
            },
          },
        },
        open: {
          on: {
            close: {
              to: "closed",
              effect: (_context, event) => report(false, event.reason),
            },
            toggle: {
              to: "closed",
              effect: (_context, event) => report(false, event.reason),
            },
            sync: { guard: (_context, event) => !event.open, to: "closed" },
          },
        },
      },
    });

    function report(open: boolean, reason: CommandDismissReason): void {
      props.peek().onOpenChange?.(open, reason);
    }

    function resetForOpen(): void {
      pendingFocus = true;
      if (props.peek().query === undefined) {
        queryText.set("");
      }
      activeId.set(undefined);
    }

    function openTransition(reason: CommandDismissReason): void {
      resetForOpen();
      report(true, reason);
    }

    // The uncontrolled state is the machine's; the controlled state is the prop.
    // This effect is the one crossing, so both agree without rendering twice.
    scope.effect(() => {
      const controlled = props().open;
      if (controlled !== undefined) {
        m.send("sync", { open: controlled });
      }
    });

    // A palette opened by default has no transition to learn it from.
    pendingFocus = props.peek().open ?? m.state.peek() === "open";

    const isOpenNow = (): boolean => props.peek().open ?? m.state.peek() === "open";

    const request = (target: boolean, reason: CommandDismissReason): void => {
      const current = props.peek();
      if (current.open !== undefined) {
        current.onOpenChange?.(target, reason);
        return;
      }
      m.send(target ? "open" : "close", { reason });
    };

    // While open the palette is a layer: an outside press closes it and Tab
    // cycles inside the panel instead of leaving it. Both are document-level
    // facts the description tree cannot express, so they are bound on open and
    // released on close — a closed palette must not keep swallowing presses.
    const activate = (): void => {
      if (!panelElement || releaseDismissals) {
        return;
      }
      releaseDismissals = bindDismissals(panelElement, (reason) => {
        request(false, reason);
        return true;
      });
      releaseTrap = trapFocus(panelElement);
    };

    const deactivate = (): void => {
      releaseDismissals?.();
      releaseDismissals = undefined;
      releaseTrap?.();
      releaseTrap = undefined;
    };

    const queryValue = (): string => props.peek().query ?? queryText.peek();

    const matches = (): CommandMatch[] =>
      filterCommandGroups(props.peek().groups, queryValue(), props.peek().filter);

    const flatOptions = (matched: readonly CommandMatch[] = matches()): FlatOption[] => {
      const options: FlatOption[] = [];
      for (let groupIndex = 0; groupIndex < matched.length; groupIndex += 1) {
        const match = matched[groupIndex];
        if (!match) {
          continue;
        }
        for (let itemIndex = 0; itemIndex < match.items.length; itemIndex += 1) {
          const item = match.items[itemIndex];
          if (item) {
            options.push({ groupIndex, itemIndex, item });
          }
        }
      }
      return options;
    };

    const optionId = (groupIndex: number, itemIndex: number): string =>
      uid() + "-option-" + String(groupIndex) + "-" + String(itemIndex);

    const groupLabelId = (groupIndex: number): string => uid() + "-group-" + String(groupIndex);

    /**
     * Where the active option is, falling back to the first enabled row.
     *
     * The fallback is what keeps aria-activedescendant valid after a query
     * change or a host swapping the groups: the recorded id may no longer exist,
     * and pointing at a removed node would make a screen reader say nothing.
     */
    const resolveActiveIndex = (
      options: readonly FlatOption[],
      current: string | undefined = activeId.peek(),
    ): number => {
      if (current !== undefined) {
        const found = options.findIndex((option) => option.item.id === current);
        if (found !== -1) {
          return found;
        }
      }
      return options.findIndex((option) => !option.item.disabled);
    };

    /**
     * One step of the list's keyboard model: a count of enabled rows, or an end.
     *
     * A command is already id-shaped — an item has an id and a disabled flag —
     * so keyboard.ts' `moveTarget` navigates the flattened rows directly and the
     * stored row is still the id, never a position. The "first enabled row is
     * already current" fallback is resolveActiveIndex's, because a palette must
     * never point aria-activedescendant at nothing.
     */
    const move = (step: ListStep): void => {
      const options = flatOptions();
      const current = options[resolveActiveIndex(options)]?.item.id ?? null;
      const rows = options.map((option) => ({
        id: option.item.id,
        disabled: option.item.disabled === true,
      }));
      const target = moveTarget(rows, current, step, { wrap: false });
      if (target !== null) {
        activeId.set(target);
      }
    };

    const runItem = (item: CommandItem): void => {
      item.run?.();
      props.peek().onRun?.(item.id);
      request(false, "run");
    };

    const runActive = (): void => {
      const options = flatOptions();
      const index = resolveActiveIndex(options);
      const option = index === -1 ? undefined : options[index];
      if (!option || option.item.disabled) {
        return;
      }
      runItem(option.item);
    };

    const onKeyDown = (event: Event): void => {
      if (!(event instanceof KeyboardEvent) || !isOpenNow()) {
        return;
      }
      const key = event.key;
      // Which keys the palette owns is keyboard.ts' intent: the arrows, the page
      // keys, Home/End, Enter as activation, one printable character as typing.
      const intent = listIntent(event);
      if (intent === undefined) {
        if (key === "Escape" || key === "Esc") {
          request(false, "escape-key");
          event.preventDefault();
        }
        return;
      }
      if (intent.kind === "type") {
        // The field types it.
        return;
      }
      if (intent.kind === "activate") {
        if (key === " " || key === "Spacebar") {
          // A space in the palette's field belongs to the query; the same space
          // on a host's own button in the panel belongs to the button.
          return;
        }
        event.preventDefault();
        runActive();
        return;
      }
      event.preventDefault();
      move(intent.step);
    };

    const onInput = (event: Event): void => {
      const target = event.target;
      if (!(target instanceof HTMLInputElement)) {
        return;
      }
      if (props.peek().query === undefined) {
        queryText.set(target.value);
      }
      props.peek().onInput?.(target.value);
      // A new query invalidates the recorded row; the view falls back to the
      // first enabled match.
      activeId.set(undefined);
    };

    /**
     * Brings the document in line with the rendered state.
     *
     * Runs from the panel ref after every patch (render.ts calls a ref once
     * attributes and children are applied) and from mount for the first render.
     * Focus and the input's value property are DOM facts the description tree
     * cannot express: `value` is an attribute, and a dirty input ignores it.
     */
    const sync = (): void => {
      if (!mounted) {
        return;
      }
      const open = isOpenNow();
      if (open !== openSeen) {
        openSeen = open;
        if (open) {
          releaseFocus = rememberFocus();
          activate();
        } else {
          // Released before focus is restored: the trap would otherwise pull
          // focus straight back into a panel that is closing.
          deactivate();
          releaseFocus?.();
          releaseFocus = undefined;
        }
      }
      if (!open || !input) {
        return;
      }
      const text = queryValue();
      if (input.value !== text) {
        input.value = text;
      }
      if (pendingFocus) {
        pendingFocus = false;
        input.focus();
      }
    };

    return {
      slots,
      api: {
        isOpen: isOpenNow,
        open: () => request(true, "imperative"),
        close: () => request(false, "imperative"),
        toggle: () => request(!isOpenNow(), "imperative"),
        query: queryValue,
        setQuery(value: string) {
          if (props.peek().query === undefined) {
            queryText.set(value);
          }
          props.peek().onInput?.(value);
          activeId.set(undefined);
        },
        activeId: () => activeId.peek(),
        run(id: string) {
          for (const group of props.peek().groups) {
            for (const item of group.items) {
              if (item.id !== id) {
                continue;
              }
              if (item.disabled) {
                return false;
              }
              runItem(item);
              return true;
            }
          }
          return false;
        },
      },
      mount(element) {
        panelElement = element;
        mounted = true;
        sync();
        bindShortcut();
        return () => {
          mounted = false;
          deactivate();
          releaseShortcut?.();
          releaseShortcut = undefined;
          releaseFocus?.();
          releaseFocus = undefined;
          pendingFocus = false;
          openSeen = false;
          input = undefined;
          panelElement = undefined;
          // The panel is portalled into the shared layer root: a host removing
          // the instance must not leave it there.
          element.remove();
        };
      },
      view() {
        const current = props();
        const open = current.open ?? m.state() === "open";
        const matched = filterCommandGroups(
          current.groups,
          current.query ?? queryText(),
          current.filter,
        );
        const options = flatOptions(matched);
        // The explicit read subscribes the view to the active row; without it a
        // keyboard move would change aria-selected but never re-render.
        const activeIndex = resolveActiveIndex(options, activeId());
        const active = activeIndex === -1 ? undefined : options[activeIndex];
        const total = options.length;

        const groups: Child[] = [];
        for (let groupIndex = 0; groupIndex < matched.length; groupIndex += 1) {
          const match = matched[groupIndex];
          if (!match) {
            continue;
          }
          const rows: Child[] = [
            {
              tag: "div",
              key: "label",
              attrs: {
                id: groupLabelId(groupIndex),
                "data-part": "group-label",
                "data-slot": "command-group-label",
              },
              children: [match.group.label],
            },
          ];
          for (let itemIndex = 0; itemIndex < match.items.length; itemIndex += 1) {
            const item = match.items[itemIndex];
            if (!item) {
              continue;
            }
            const isActive =
              active !== undefined &&
              active.groupIndex === groupIndex &&
              active.itemIndex === itemIndex;
            const rowAttrs: Record<string, AttrValue> = {
              id: optionId(groupIndex, itemIndex),
              role: "option",
              "aria-selected": isActive ? "true" : "false",
              "aria-disabled": item.disabled ? "true" : undefined,
              "data-value": item.id,
              "data-part": "option",
              "data-slot": "command-item",
              "data-active": isActive ? "" : undefined,
              "data-highlighted": isActive ? "" : undefined,
              "data-disabled": item.disabled ? "" : undefined,
            };
            const rowChildren: Child[] = [];
            if (item.icon !== undefined && item.icon.length > 0) {
              // Decoration beside the name: hidden from the accessibility tree,
              // so the row's name is still its label.
              rowChildren.push({
                tag: "span",
                attrs: {
                  "aria-hidden": "true",
                  "data-part": "item-icon",
                  "data-slot": "command-item-icon",
                },
                children: [...item.icon],
              });
            }
            rowChildren.push({
              tag: "span",
              attrs: { "data-part": "option-label", "data-slot": "command-item-text" },
              children: [item.label],
            });
            if (item.shortcut !== undefined && item.shortcut !== "") {
              rowChildren.push({
                tag: "span",
                attrs: {
                  "data-part": "option-shortcut",
                  "data-slot": "command-shortcut",
                  "aria-hidden": "true",
                },
                children: [item.shortcut],
              });
            }
            rows.push({
              tag: "div",
              key: item.id,
              attrs: rowAttrs,
              on: {
                click: () => {
                  if (!item.disabled) {
                    runItem(item);
                  }
                },
              },
              children: rowChildren,
            });
          }
          groups.push({
            tag: "div",
            key: match.group.id,
            attrs: {
              role: "group",
              "data-slot": "command-group",
              "data-group": match.group.id,
              "aria-labelledby": groupLabelId(groupIndex),
            },
            children: rows,
          });
        }

        // A polite live region over the results. The count is the one piece of
        // state a screen-reader user cannot see when the query hides the rows
        // they would have read, so it is announced rather than only drawn.
        const countText =
          total === 0 ? "No commands" : total === 1 ? "1 command" : String(total) + " commands";
        // Only a live region while there is something to count: with no
        // matches the empty state below is already the status, and two live
        // regions announcing the same nothing is noise for a screen reader.
        const statusRow: Child = {
          tag: "div",
          attrs: {
            role: total > 0 ? "status" : undefined,
            "aria-live": total > 0 ? "polite" : undefined,
            "data-part": "status",
            "data-slot": "command-status",
            "data-count": total,
          },
          ...(total > 0 ? { children: [countText] } : {}),
        };

        const listChildren: Child[] = groups;
        if (total === 0) {
          listChildren.push({
            tag: "div",
            key: "empty",
            attrs: { role: "status", "data-part": "empty", "data-slot": "command-empty" },
            children: ["No commands found"],
          });
        }

        const activeDescendant =
          open && active !== undefined
            ? optionId(active.groupIndex, active.itemIndex)
            : undefined;

        return {
          tag: "div",
          portal: true,
          ref: (element) => {
            if (element instanceof HTMLElement) {
              panelElement = element;
              // Runs after the patch applied this flush's attributes: the
              // hidden state, the input's value and the open/closed edges are
              // DOM facts, not description facts.
              sync();
            }
          },
          attrs: {
            role: "dialog",
            "aria-label": current.label,
            "data-state": open ? "open" : "closed",
            "data-part": "panel",
            "data-slot": "command",
            hidden: open ? undefined : true,
            // Anchored to the viewport, not to a trigger: no positioning engine,
            // nothing to measure and nothing to flip.
            style: [
              "position: fixed",
              "left: 50%",
              "top: 50%",
              "transform: translate(-50%, -50%)",
              "z-index: 1000",
            ].join("; "),
          },
          on: { keydown: onKeyDown },
          children: [
            {
              tag: "input",
              ref: (element) => {
                input = element instanceof HTMLInputElement ? element : undefined;
              },
              attrs: {
                id: inputId(),
                type: "text",
                role: "combobox",
                value: current.query ?? queryText(),
                placeholder: current.placeholder,
                "aria-label": current.label,
                "aria-controls": listboxId(),
                "aria-expanded": open ? "true" : "false",
                "aria-autocomplete": "list",
                "aria-activedescendant": activeDescendant,
                autocomplete: "off",
                spellcheck: false,
                "data-part": "input",
                "data-slot": "command-input",
              },
              on: { input: onInput },
            },
            statusRow,
            {
              tag: "div",
              attrs: {
                id: listboxId(),
                role: "listbox",
                "aria-label": current.label + " results",
                "data-part": "list",
                "data-slot": "command-list",
              },
              children: listChildren,
            },
            // The panel slot closes the body: the field and the results are the
            // component's own, so the host's parts (a footer, a hint row) follow
            // them. The panel's children never change length, so its index is
            // stable and no key is needed.
            panelSlot(slots, "div"),
          ],
        };
      },
    };
  },
});
